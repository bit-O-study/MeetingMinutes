/**
 * 바로 잡는 약속과 참석의 입력 규칙. DB·React 와 무관해서 단위 테스트로 고정한다.
 *
 * 날짜가 이미 정해진 약속은 조율을 거치지 않고 처음부터 confirmed 로 저장한다.
 * 테이블은 조율(meetings)과 같고, 후보 기간을 약속 날짜와 똑같이 둔다.
 */
import { z } from "zod";

import { addDays, daysInclusive, isIsoDay } from "./calendar-dates";

const day = z.string().refine(isIsoDay, "날짜를 확인해 주세요.");
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "시각을 확인해 주세요.");

const fields = {
  title: z.string().trim().min(1, "약속 이름을 입력해 주세요.").max(120, "약속 이름은 120자까지예요."),
  location: z.string().trim().max(200, "장소는 200자까지예요."),
  memo: z.string().trim().max(4000),
  start: day,
  end: day,
  from: time.nullable(),
  to: time.nullable(),
};

export const MAX_REPEAT_WEEKS = 12;

/** 반복 회차의 날짜들. 첫 회차를 포함한다. */
export function weeklyDates(start: string, end: string, weeks: number): { start: string; end: string }[] {
  return Array.from({ length: weeks }, (_, i) => ({ start: addDays(start, i * 7), end: addDays(end, i * 7) }));
}

type Times = { start: string; end: string; from: string | null; to: string | null };

function checkTimes(value: Times, ctx: z.RefinementCtx) {
  const issue = (message: string) => ctx.addIssue({ code: "custom", message });
  if (!isIsoDay(value.start) || !isIsoDay(value.end)) return;
  if (value.end < value.start) return issue("끝나는 날이 시작보다 빠를 수 없어요.");
  if (daysInclusive(value.start, value.end) > 7) issue("약속은 최대 7일까지예요.");
  if ((value.from === null) !== (value.to === null)) return issue("시작과 종료 시각을 함께 정해 주세요.");
  if (value.from && value.to) {
    // 여러 날 약속은 종일로만 둔다(기존 모임 규칙과 같다).
    if (value.start !== value.end) return issue("여러 날 약속은 종일로만 잡을 수 있어요.");
    if (value.from >= value.to) issue("종료 시각을 시작 이후로 정해 주세요.");
  }
}

export const appointmentInput = z
  .object({
    spaceId: z.string().uuid(),
    createNote: z.boolean(),
    /** 매주 같은 요일에 만들 횟수. 1이면 반복 없음. 각 회차는 따로 수정·취소하는 별개의 약속이다. */
    repeatWeeks: z.number().int().min(1).max(MAX_REPEAT_WEEKS).default(1),
    ...fields,
  })
  .strict()
  .superRefine(checkTimes);

export const appointmentUpdateInput = z
  .object({ meetingId: z.string().uuid(), version: z.number().int().positive(), ...fields })
  .strict()
  .superRefine(checkTimes);

/**
 * 날짜를 그대로 둔 수정에서 저장할 시각.
 *
 * 예전에는 여러 날 약속에도 시각을 둘 수 있었다. 지금 입력창은 여러 날이면 시각을 비워 보내므로,
 * 그대로 저장하면 메모만 고쳐도 시각이 지워지고 "약속 변경" 알림까지 나갔다.
 */
export function timesToSave(next: Times, before: { start: string | null; end: string | null; from: string | null; to: string | null }) {
  const sameDays = next.start === before.start && next.end === before.end;
  if (sameDays && next.start !== next.end && next.from === null) return { from: before.from, to: before.to };
  return { from: next.from, to: next.to };
}

export const attendanceInput = z
  .object({ meetingId: z.string().uuid(), answer: z.enum(["yes", "maybe", "no"]) })
  .strict();
