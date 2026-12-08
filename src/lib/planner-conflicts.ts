import type { CalendarEntry } from "./calendar-entries";
import type { PlannerInput } from "./planner";

/** 종일·투표 후보는 시간을 점유하지 않는다. 끝나는 시간과 다음 시작 시간이 같으면 충돌이 아니다. */
export function plannerConflicts(input: PlannerInput, entries: CalendarEntry[], editingId?: string) {
  if (input.mode !== "fixed" || input.allDay || !input.date || !input.from || !input.to || input.from >= input.to) return [];
  const from=input.from, to=input.to, date=input.date;
  return entries.filter(entry => entry.kind !== "poll" && !entry.done && entry.from && entry.to && entry.start <= date && entry.end >= date
    && entry.from < to && from < entry.to && !(entry.source.type === "planner" && entry.source.id === editingId));
}
