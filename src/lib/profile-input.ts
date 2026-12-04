import { z } from "zod";

export const profileInput = z.object({
  nickname: z.string().trim().min(2, "닉네임은 2~20자로 입력해 주세요.").max(20, "닉네임은 2~20자로 입력해 주세요."),
  bio: z.string().trim().max(80, "한 줄 소개는 80자 이내로 입력해 주세요."),
  tone: z.enum(["lavender", "sage", "peach"]),
  version: z.coerce.number().int().positive(),
}).strict();

export const withdrawalInput = z.object({
  confirmation: z.literal("탈퇴", { error: "확인란에 ‘탈퇴’를 입력해 주세요." }),
  agree: z.literal("on", { error: "탈퇴 안내를 확인해 주세요." }),
  password: z.string().min(12, "현재 비밀번호를 입력해 주세요.").max(128),
});

export type Profile = { name: string; bio: string; tone: "lavender" | "sage" | "peach"; image: string | null; version: number; email: string };
export type AccountResult = { ok: true } | { ok: false; error: string };
