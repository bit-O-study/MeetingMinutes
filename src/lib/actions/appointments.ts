"use server";

import { and, eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";

import { requireSpaceMember, type SpaceAccess } from "@/lib/access";
import { appointmentInput, appointmentUpdateInput, attendanceInput, timesToSave, weeklyDates } from "@/lib/appointments";
import { dayRangeLabel, daysInclusive, shortDay } from "@/lib/calendar-dates";
import { db } from "@/lib/db";
import { meetingResponses, meetings, projectMessages, spaces } from "@/lib/db/schema";
import { createMeetingNote } from "@/lib/meeting-note";
import { todayInSeoul } from "@/lib/utils";

import type { MeetingResult } from "./meetings";

const NOT_FOUND: MeetingResult = { ok: false, message: "약속을 찾을 수 없습니다." };

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

async function loadForMember(meetingId: string): Promise<{ meeting: typeof meetings.$inferSelect; access: SpaceAccess } | null> {
  const [meeting] = await db.select().from(meetings).where(eq(meetings.id, meetingId)).limit(1);
  if (!meeting) return null;
  const access = await requireSpaceMember(meeting.spaceId);
  return { meeting, access };
}

async function postChat(tx: Tx, spaceId: string, userId: string, lines: string[]) {
  await tx.insert(projectMessages).values({ id: crypto.randomUUID(), spaceId, body: lines.join("\n"), createdBy: userId });
  await tx.update(spaces).set({ lastActivityAt: new Date() }).where(eq(spaces.id, spaceId));
}

function revalidate(spaceId: string, meetingId: string) {
  revalidatePath(`/s/${spaceId}`);
  revalidatePath(`/s/${spaceId}/m/${meetingId}`);
  revalidatePath("/calendar");
  revalidatePath("/");
}

function whenText(start: string, end: string, from: string | null, to: string | null) {
  return `${dayRangeLabel(start, end)}${from && to ? ` ${from}–${to}` : ""}`;
}

/** 날짜가 정해진 약속을 바로 만든다. 생성·공지·회의록은 한 트랜잭션이다. */
export async function createAppointment(input: unknown): Promise<MeetingResult> {
  const parsed = appointmentInput.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };
  const data = parsed.data;
  const access = await requireSpaceMember(data.spaceId);
  if (data.start < todayInSeoul()) return { ok: false, message: "지난 날짜에는 약속을 잡을 수 없어요." };

  const dates = weeklyDates(data.start, data.end, data.repeatWeeks);
  const id = await db.transaction(async (tx) => {
    const rows = await tx
      .insert(meetings)
      .values(dates.map((date) => ({
        spaceId: data.spaceId,
        title: data.title,
        location: data.location,
        memo: data.memo,
        status: "confirmed" as const,
        spanDays: daysInclusive(date.start, date.end),
        windowStart: date.start,
        windowEnd: date.end,
        createdBy: access.userId,
        confirmedStart: date.start,
        confirmedEnd: date.end,
        confirmedFrom: data.from,
        confirmedTo: data.to,
        confirmedAt: new Date(),
      })))
      .returning({ id: meetings.id, start: meetings.confirmedStart });
    const first = rows.find((row) => row.start === data.start)!;
    // 회의록은 첫 회차에만 만든다. 몇 주 뒤의 빈 노트를 미리 쌓지 않는다.
    const noteId = data.createNote
      ? await createMeetingNote(tx, { id: first.id, spaceId: data.spaceId, title: data.title }, access, data.start)
      : null;
    // 공지는 회차 수와 관계없이 한 번만 올린다.
    const lines = [`[약속] ${data.title}`, whenText(data.start, data.end, data.from, data.to)];
    if (data.repeatWeeks > 1) lines.push(`매주 ${data.repeatWeeks}회 · 마지막 ${shortDay(dates.at(-1)!.start)}`);
    if (data.location) lines.push(`장소 ${data.location}`);
    lines.push(`참석 여부를 알려 주세요: /s/${data.spaceId}/m/${first.id}`);
    if (noteId) lines.push(`회의록: /s/${data.spaceId}/n/${noteId}`);
    await postChat(tx, data.spaceId, access.userId, lines);
    return first.id;
  });
  revalidate(data.spaceId, id);
  return { ok: true, id };
}

/** 확정된 약속의 내용을 바꾼다. 날짜·시각·장소가 바뀐 경우에만 대화에 알린다. */
export async function updateAppointment(input: unknown): Promise<MeetingResult> {
  const parsed = appointmentUpdateInput.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };
  const data = parsed.data;
  const loaded = await loadForMember(data.meetingId);
  if (!loaded) return NOT_FOUND;
  const { meeting, access } = loaded;
  if (access.role !== "owner" && meeting.createdBy !== access.userId) {
    return { ok: false, message: "만든 사람이나 프로젝트 소유자만 할 수 있어요." };
  }
  if (meeting.status !== "confirmed") return { ok: false, message: "확정된 약속만 수정할 수 있어요." };

  const dateChanged = data.start !== meeting.confirmedStart || data.end !== meeting.confirmedEnd;
  if (dateChanged && data.start < todayInSeoul()) return { ok: false, message: "지난 날짜로는 옮길 수 없어요." };
  const { from, to } = timesToSave(data, { start: meeting.confirmedStart, end: meeting.confirmedEnd, from: meeting.confirmedFrom, to: meeting.confirmedTo });
  const announce = dateChanged || from !== meeting.confirmedFrom || to !== meeting.confirmedTo || data.location !== meeting.location;

  const changed = await db.transaction(async (tx) => {
    const [row] = await tx
      .update(meetings)
      .set({
        title: data.title,
        location: data.location,
        memo: data.memo,
        confirmedStart: data.start,
        confirmedEnd: data.end,
        confirmedFrom: from,
        confirmedTo: to,
        ...(dateChanged ? { windowStart: data.start, windowEnd: data.end, spanDays: daysInclusive(data.start, data.end) } : {}),
        version: sql`${meetings.version} + 1`,
        updatedAt: new Date(),
      })
      .where(and(eq(meetings.id, meeting.id), eq(meetings.status, "confirmed"), eq(meetings.version, data.version)))
      .returning({ id: meetings.id });
    if (!row) return false;
    // 새 날짜에 남아 있던 조율 때의 답이 참석 응답으로 둔갑하지 않게 비운다.
    if (dateChanged) {
      await tx.delete(meetingResponses).where(and(eq(meetingResponses.meetingId, meeting.id), eq(meetingResponses.day, data.start)));
    }
    if (announce) {
      const lines = [`[약속 변경] ${data.title}`, whenText(data.start, data.end, from, to)];
      if (data.location) lines.push(`장소 ${data.location}`);
      if (dateChanged) lines.push(`날짜가 바뀌었어요. 참석 여부를 다시 알려 주세요: /s/${meeting.spaceId}/m/${meeting.id}`);
      await postChat(tx, meeting.spaceId, access.userId, lines);
    }
    return true;
  });
  if (!changed) return { ok: false, message: "다른 곳에서 먼저 바뀌었어요. 새로고침해 주세요." };
  revalidate(meeting.spaceId, meeting.id);
  return { ok: true, id: meeting.id };
}

/** 내 참석 여부만 저장한다. 약속 시작일의 응답 행을 쓰고, userId 는 세션에서 읽는다. */
export async function setAttendance(input: unknown): Promise<MeetingResult> {
  const parsed = attendanceInput.safeParse(input);
  if (!parsed.success) return { ok: false, message: "응답을 확인해 주세요." };
  const loaded = await loadForMember(parsed.data.meetingId);
  if (!loaded) return NOT_FOUND;
  const { meeting, access } = loaded;
  if (meeting.status !== "confirmed" || !meeting.confirmedStart) return { ok: false, message: "확정된 약속에만 답할 수 있어요." };
  await db
    .insert(meetingResponses)
    .values({ meetingId: meeting.id, day: meeting.confirmedStart, userId: access.userId, answer: parsed.data.answer })
    .onConflictDoUpdate({
      target: [meetingResponses.meetingId, meetingResponses.day, meetingResponses.userId],
      set: { answer: parsed.data.answer, updatedAt: new Date() },
    });
  revalidate(meeting.spaceId, meeting.id);
  return { ok: true, id: meeting.id };
}
