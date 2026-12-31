import assert from "node:assert/strict";
import test from "node:test";
import { appointmentInput, timesToSave, weeklyDates } from "./appointments";

const base = { spaceId: "3f0e8a52-6f0a-4c47-9d0b-1c2f6a1f5b10", title: "스터디", location: "", memo: "", start: "2026-12-10", end: "2026-12-10", from: "19:00", to: "21:00", createNote: false };
const ok = (patch: object) => appointmentInput.safeParse({ ...base, ...patch }).success;

test("바로 잡는 약속: 하루 시간 약속과 여러 날 종일 약속을 받는다", () => {
  assert.equal(ok({}), true);
  assert.equal(ok({ end: "2026-12-12", from: null, to: null }), true);
});

test("바로 잡는 약속: 뒤집힌 날짜·시각, 8일 이상, 여러 날 시각, 모르는 키를 거절한다", () => {
  assert.equal(ok({ end: "2026-12-09" }), false);
  assert.equal(ok({ from: "21:00", to: "19:00" }), false);
  assert.equal(ok({ to: null }), false);
  assert.equal(ok({ end: "2026-12-17", from: null, to: null }), false);
  assert.equal(ok({ end: "2026-12-11" }), false);
  assert.equal(ok({ start: "2026-02-31" }), false);
  assert.equal(ok({ createdBy: "x" }), false);
  assert.equal(ok({ title: "  " }), false);
});

test("매주 반복: 첫 회차를 포함해 7일 간격이고 달·해를 넘겨도 맞는다", () => {
  assert.deepEqual(weeklyDates("2026-12-24", "2026-12-25", 3), [
    { start: "2026-12-24", end: "2026-12-25" },
    { start: "2026-12-31", end: "2027-01-01" },
    { start: "2027-01-07", end: "2027-01-08" },
  ]);
  assert.equal(ok({ repeatWeeks: 12 }), true);
  assert.equal(ok({ repeatWeeks: 13 }), false);
  assert.equal(ok({ repeatWeeks: 0 }), false);
});

test("여러 날 약속은 날짜를 그대로 두면 예전 시각을 지킨다", () => {
  const before = { start: "2026-12-10", end: "2026-12-11", from: "10:00", to: "18:00" };
  const days = { start: "2026-12-10", end: "2026-12-11", from: null, to: null };
  assert.deepEqual(timesToSave(days, before), { from: "10:00", to: "18:00" });
  assert.deepEqual(timesToSave({ ...days, end: "2026-12-12" }, before), { from: null, to: null });
  // 하루 약속을 종일로 바꾸는 것은 그대로 받는다
  assert.deepEqual(timesToSave({ ...days, end: "2026-12-10" }, { ...before, end: "2026-12-10" }), { from: null, to: null });
});
