import assert from "node:assert/strict";
import { test } from "node:test";
import { stepMonth } from "./calendar-dates.js";
import { sortMeetings } from "./meetings.js";

const confirmed = (id: string, day: string, from: string | null = null, end = day) => ({ id, status: "confirmed", confirmedStart: day, confirmedEnd: end, confirmedFrom: from });

test("약속 목록은 투표 중, 가까운 약속, 최근에 지난 약속 순이다", () => {
  const list = [
    confirmed("지난주", "2026-12-20"), confirmed("다음달", "2027-01-20"), confirmed("오늘 저녁", "2026-12-30", "19:00"),
    { id: "투표", status: "polling", confirmedStart: null, confirmedEnd: null, confirmedFrom: null },
    confirmed("오늘 아침", "2026-12-30", "09:00"), confirmed("어제", "2026-12-29"), confirmed("이어지는 중", "2026-12-28", null, "2026-12-31"),
  ];
  assert.deepEqual(sortMeetings(list, "2026-12-30").map((m) => m.id), ["투표", "이어지는 중", "오늘 아침", "오늘 저녁", "다음달", "어제", "지난주"]);
});
test("달 이동은 열 수 있는 기간 끝에서 멈춘다", () => {
  assert.equal(stepMonth("2000-01", -1), "2000-01");
  assert.equal(stepMonth("2100-12", 1), "2100-12");
  assert.equal(stepMonth("2026-12", 1), "2027-01");
});
