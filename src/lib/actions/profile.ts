"use server";

import { and, eq, isNull, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import sharp from "sharp";
import { requireUser } from "@/lib/auth";
import { deactivateAccount } from "@/lib/account-store";
import { db } from "@/lib/db";
import { passwordCredentials, users } from "@/lib/db/schema";
import { allowAuthAttempt } from "@/lib/password-auth";
import { verifyPassword } from "@/lib/password";
import { profileInput, withdrawalInput, type AccountResult } from "@/lib/profile-input";
import { sessionCookie } from "@/lib/session-cookie";

export async function updateProfile(form: FormData): Promise<AccountResult> {
  const user = await requireUser();
  const parsed = profileInput.safeParse({ nickname: form.get("nickname"), bio: form.get("bio"), tone: form.get("tone"), version: form.get("version") });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const photo = form.get("photo"), operation = form.get("photoOperation");
  if (!["keep", "replace", "remove"].includes(String(operation))) return { ok: false, error: "사진을 다시 선택해 주세요." };
  let image: string | null | undefined;
  if (operation === "remove") image = null;
  if (operation === "replace") {
    if (!(photo instanceof File) || photo.size === 0 || photo.size > 220_000) return { ok: false, error: "사진을 다시 선택해 주세요." };
    try {
      // 브라우저 변환을 신뢰하지 않고 재인코딩하여 SVG·메타데이터·과도한 해상도를 차단한다.
      const buffer = Buffer.from(await photo.arrayBuffer());
      const pipeline = sharp(buffer, { limitInputPixels: 16_000_000, animated: false });
      const metadata = await pipeline.metadata();
      if (!metadata.format || !["jpeg", "png", "webp"].includes(metadata.format)) return { ok: false, error: "JPG, PNG, WebP 사진을 선택해 주세요." };
      const normalized = await pipeline.rotate().resize(256, 256, { fit: "cover" }).webp({ quality: 80 }).toBuffer();
      if (normalized.length > 96_000) return { ok: false, error: "사진 용량이 커요. 다른 사진을 선택해 주세요." };
      image = `data:image/webp;base64,${normalized.toString("base64")}`;
    } catch { return { ok: false, error: "사진을 읽지 못했어요. 다른 사진을 선택해 주세요." }; }
  }
  try {
    const [changed] = await db.update(users).set({ name: parsed.data.nickname, bio: parsed.data.bio, profileTone: parsed.data.tone, profileVersion: sql`${users.profileVersion} + 1`, ...(image !== undefined ? { image } : {}) })
      .where(and(eq(users.id, user.id), isNull(users.deactivatedAt), eq(users.profileVersion, parsed.data.version))).returning({ id: users.id });
    if (!changed) return { ok: false, error: "다른 화면에서 프로필이 변경됐어요. 새로고침한 뒤 다시 수정해 주세요." };
    revalidatePath("/", "layout");
    return { ok: true };
  } catch { return { ok: false, error: "프로필을 변경하지 못했어요. 입력 내용은 유지됩니다. 다시 시도해 주세요." }; }
}

export async function withdrawAccount(form: FormData): Promise<AccountResult> {
  const user = await requireUser();
  const parsed = withdrawalInput.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  try {
    const [credential] = await db.select().from(passwordCredentials).where(eq(passwordCredentials.userId, user.id));
    if (!credential) return { ok: false, error: "비밀번호를 확인할 수 없는 계정이에요. 관리자에게 문의해 주세요." };
    if (!await allowAuthAttempt(credential.email, `withdraw:${user.id}`)) return { ok: false, error: "시도가 많아요. 15분 후 다시 시도해 주세요." };
    if (!await verifyPassword(parsed.data.password, credential.passwordHash)) return { ok: false, error: "현재 비밀번호를 확인해 주세요." };
    const result = await deactivateAccount(user.id, credential.passwordHash);
    if (result === "owner") return { ok: false, error: "소유 중인 프로젝트가 있어요. 소유권을 넘기거나 프로젝트를 삭제한 뒤 다시 진행해 주세요." };
    if (result !== "done") return { ok: false, error: "계정 상태가 변경됐어요. 다시 로그인한 뒤 확인해 주세요." };
  } catch { return { ok: false, error: "탈퇴를 처리하지 못했어요. 잠시 후 다시 시도해 주세요." }; }
  (await cookies()).delete(sessionCookie.name);
  revalidatePath("/", "layout");
  redirect("/goodbye");
}
