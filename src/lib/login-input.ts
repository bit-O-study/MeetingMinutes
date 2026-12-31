import { z } from "zod";

export const loginInput = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  password: z.string().min(12).max(128),
});

export const registrationInput = loginInput.extend({
  name: z.string().trim().min(1).max(50),
  passwordConfirm: z.string(),
}).refine((input) => input.password === input.passwordConfirm);

export function loginReturnTo(value: unknown): string {
  // 아는 화면만 허용해 외부 주소나 로그인 반복 이동을 막는다.
  if (typeof value !== "string" || value.length > 500) return "/";
  return /^\/join\/[a-zA-Z0-9_-]+$/.test(value) || APP_PATH.test(value) ? value : "/";
}

/** proxy.ts가 지금 연 주소를 담는 요청 헤더. 값은 loginReturnTo로 걸러서만 쓴다. */
export const PATH_HEADER = "x-moa-path";

const ID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
/** 물음표 뒤에는 '/'나 ':'가 없어야 한다. 주소를 숨겨 넣을 수 없게 한다. */
const APP_PATH = new RegExp(
  `^/(s/${ID}(/(new|web|n/${ID}|m/${ID}))?|projects|tasks|calendar(/timetable)?|polls(/(new|${ID}))?|inbox|search|settings(/(profile|withdraw))?|spaces/new)([?][A-Za-z0-9_.~%&=+-]*)?$`, "i");
