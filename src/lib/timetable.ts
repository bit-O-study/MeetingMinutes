import { z } from "zod";
import { addDays, isIsoDay } from "@/lib/calendar-dates";
import { PERSONAL_LAYER, type CalendarEntry } from "@/lib/calendar-entries";

const date = z.string().refine(v => isIsoDay(v) && v >= "2000-01-01" && v <= "2100-12-31", "날짜를 확인해 주세요.");
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "시간을 확인해 주세요.");
export const timetableInput = z.object({
  title: z.string().trim().min(1, "이름을 입력해 주세요.").max(80),
  weekday: z.number().int().min(0).max(6), from: time, to: time,
  startDate: date, endDate: date, memo: z.string().trim().max(500),
}).strict().superRefine((v, ctx) => {
  const error = (message: string) => ctx.addIssue({ code: "custom", message });
  if (v.from >= v.to) error("종료 시간을 시작 시간 이후로 선택해 주세요.");
  if (v.startDate > v.endDate) error("종료일은 시작일 이후여야 해요.");
  if (isIsoDay(v.startDate) && isIsoDay(v.endDate)) {
    if (Date.parse(v.endDate) - Date.parse(v.startDate) > 731 * 86400000) error("적용 기간은 2년 이내로 선택해 주세요.");
    if (firstOccurrence(v.startDate, v.weekday) > v.endDate) error("적용 기간에 선택한 요일이 없어요.");
  }
});
export type TimetableInput = z.infer<typeof timetableInput>;
export type TimetableSlot = TimetableInput & { id: string; version: number };
export const timetableKey = z.object({ id: z.string().uuid(), version: z.number().int().nonnegative() }).strict();
export const WEEKDAY_NAMES = ["월", "화", "수", "목", "금", "토", "일"] as const;

export function firstOccurrence(from: string, weekday: number) {
  return addDays(from, (weekday - new Date(`${from}T00:00:00Z`).getUTCDay() + 7) % 7);
}
export function slotsOverlap(a: TimetableInput, b: TimetableInput) {
  if (a.weekday !== b.weekday || a.to <= b.from || b.to <= a.from) return false;
  return firstOccurrence(a.startDate > b.startDate ? a.startDate : b.startDate, a.weekday) <= (a.endDate < b.endDate ? a.endDate : b.endDate);
}
export function timetableEntries(slots: TimetableSlot[], from: string, to: string): CalendarEntry[] {
  if (!isIsoDay(from) || !isIsoDay(to) || from > to || Date.parse(to) - Date.parse(from) > 62 * 86400000) throw new Error("조회 기간을 확인해 주세요.");
  return slots.flatMap(slot => {
    const end = slot.endDate < to ? slot.endDate : to;
    const result: CalendarEntry[] = [];
    for (let day = firstOccurrence(slot.startDate > from ? slot.startDate : from, slot.weekday); day <= end; day = addDays(day, 7)) {
      result.push({ id: `timetable:${slot.id}:${day}`, kind: "event", layerId: PERSONAL_LAYER,
        title: slot.title, start: day, end: day, from: slot.from, to: slot.to, done: false, overdue: false,
        href: `/calendar/timetable?edit=${slot.id}`, linkTitle: null, note: `시간표 · 매주 ${WEEKDAY_NAMES[(slot.weekday + 6) % 7]}요일`,
        source: { type: "timetable", id: slot.id },
      });
    }
    return result;
  });
}
