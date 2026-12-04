"use server";

import { and, eq, isNull, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { personalTimetable as slots, users } from "@/lib/db/schema";
import { slotsOverlap, timetableInput, timetableKey } from "@/lib/timetable";

type Result = { ok: true } | { ok: false; error: string };
const conflict: Result = { ok: false, error: "다른 화면에서 변경됐거나 찾을 수 없는 시간표예요. 닫고 새로고침한 뒤 다시 확인해 주세요." };

export async function saveTimetable(identity: unknown, input: unknown): Promise<Result> {
  const user = await requireUser();
  const key = timetableKey.safeParse(identity), parsed = timetableInput.safeParse(input);
  if (!key.success || !parsed.success) return { ok: false, error: !parsed.success ? parsed.error.issues[0].message : "요청을 확인해 주세요." };
  try {
    const result = await db.transaction(async tx => {
      // 같은 사용자에게 동시에 온 추가 요청도 시간 겹침 검사를 통과해 두 건 저장되지 않게 한다.
      const [active] = await tx.select({ id: users.id }).from(users).where(and(eq(users.id, user.id), isNull(users.deactivatedAt))).for("update");
      if (!active) return conflict;
      const existing = await tx.select().from(slots).where(eq(slots.ownerId, user.id));
      const current = existing.find(row => row.id === key.data.id);
      if (key.data.version === 0 && current) {
        return Object.entries(parsed.data).every(([name, value]) => current[name as keyof typeof parsed.data] === value) ? { ok: true as const } : conflict;
      }
      if (key.data.version > 0 && (!current || current.version !== key.data.version)) return conflict;
      if (!current && existing.length >= 100) return { ok: false as const, error: "시간표는 100개까지 등록할 수 있어요. 지난 시간표를 정리해 주세요." };
      if (existing.some(row => row.id !== key.data.id && slotsOverlap(row, parsed.data))) return { ok: false as const, error: "같은 요일과 기간에 시간이 겹치는 시간표가 있어요." };
      if (current) await tx.update(slots).set({ ...parsed.data, version: sql`${slots.version} + 1`, updatedAt: new Date() }).where(and(eq(slots.id, current.id), eq(slots.ownerId, user.id)));
      else {
        const inserted = await tx.insert(slots).values({ id: key.data.id, ownerId: user.id, ...parsed.data }).onConflictDoNothing().returning({ id: slots.id });
        if (!inserted.length) return conflict;
      }
      return { ok: true as const };
    });
    if (result.ok) revalidatePath("/", "layout");
    return result;
  } catch { return { ok: false, error: "시간표를 반영하지 못했어요. 입력 내용은 유지됩니다. 다시 시도해 주세요." }; }
}

export async function deleteTimetable(identity: unknown): Promise<Result> {
  const user = await requireUser();
  const key = timetableKey.safeParse(identity);
  if (!key.success || key.data.version === 0) return conflict;
  try {
    const result = await db.delete(slots).where(and(eq(slots.ownerId, user.id), eq(slots.id, key.data.id), eq(slots.version, key.data.version))).returning({ id: slots.id });
    if (!result.length) return conflict;
    revalidatePath("/", "layout");
    return { ok: true };
  } catch { return { ok: false, error: "시간표를 삭제하지 못했어요. 다시 시도해 주세요." }; }
}
