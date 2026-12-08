import assert from "node:assert/strict";
import { test } from "node:test";
import { gridHours, minuteTime, mondayOf, slotsInWeek, timeMinutes, slotTone } from "./timetable-grid";
import type { TimetableSlot } from "./timetable";
const slot: TimetableSlot = { id:"one",version:1,title:"자료구조",weekday:1,from:"09:30",to:"11:00",startDate:"2026-12-01",endDate:"2026-12-31",memo:"공학관 201" };
test("주간 격자는 실제 발생 주만 표시하고 일요일·연도 경계를 처리한다",()=>{
  assert.equal(mondayOf("2027-01-03"),"2026-12-28");
  assert.equal(slotsInWeek([slot],"2026-11-30").length,0);
  assert.equal(slotsInWeek([slot],"2026-12-07").length,1);
  assert.equal(slotsInWeek([slot],"2027-01-04").length,0);
  assert.equal(slotsInWeek([{...slot,weekday:0}],"2026-12-21").length,1);
});
test("이른 시간·심야·분 단위 수업도 격자에서 잘리지 않는다",()=>{
  assert.deepEqual(gridHours([]),{start:9,end:18});
  assert.deepEqual(gridHours([{...slot,from:"00:15",to:"23:59"}]),{start:0,end:24});
  assert.equal(timeMinutes("09:30"),570);
  assert.equal(minuteTime(1439),"23:59");
  assert.equal(slotTone("자료구조"),slotTone("자료구조"));
});
