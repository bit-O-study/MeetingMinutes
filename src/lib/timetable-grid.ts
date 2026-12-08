import { addDays } from "./calendar-dates";
import { firstOccurrence, type TimetableSlot } from "./timetable";

export const timeMinutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
export const minuteTime = (minutes: number) => `${Math.floor(minutes / 60).toString().padStart(2, "0")}:${(minutes % 60).toString().padStart(2, "0")}`;
export function mondayOf(day: string) {
  return addDays(day, -((new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7));
}
/** 서로 다른 학기 수업이 같은 칸에 겹치지 않도록 실제 해당 주에 발생하는 수업만 표시한다. */
export function slotsInWeek(slots: TimetableSlot[], monday: string) {
  const sunday = addDays(monday, 6);
  return slots.filter(slot => firstOccurrence(slot.startDate > monday ? slot.startDate : monday, slot.weekday) <= (slot.endDate < sunday ? slot.endDate : sunday));
}
export function gridHours(slots: TimetableSlot[]) {
  return { start: Math.min(9, ...slots.map(slot => Math.floor(timeMinutes(slot.from) / 60))), end: Math.max(18, ...slots.map(slot => Math.ceil(timeMinutes(slot.to) / 60))) };
}
export function slotTone(title: string) {
  // 이름이 같으면 요일이 달라도 같은 색으로 보여 같은 수업임을 알아볼 수 있다.
  return [...title].reduce((hash, char) => (hash * 31 + char.charCodeAt(0)) >>> 0, 0) % 5;
}
