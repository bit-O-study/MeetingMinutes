import assert from "node:assert/strict";
import { test } from "node:test";
import { timetableInput, timetableEntries, slotsOverlap, type TimetableSlot } from "./timetable";
import { profileInput, withdrawalInput } from "./profile-input";
const slot: TimetableSlot = { id: "11111111-1111-4111-8111-111111111111", version: 1, title: "스터디", weekday: 1, from: "09:00", to: "10:00", startDate: "2026-12-01", endDate: "2026-12-31", memo: "" };
test("시간표는 적용 기간의 월요일만 만들고 원본 수정 링크를 유지한다", () => {
 const entries = timetableEntries([slot], "2026-11-30", "2027-01-10");
 assert.deepEqual(entries.map(e => e.start), ["2026-12-07","2026-12-14","2026-12-21","2026-12-28"]);
 assert.ok(entries.every(e => e.href === `/calendar/timetable?edit=${slot.id}` && e.source.type === "timetable"));
 assert.equal(timetableEntries([slot], "2026-12-08", "2026-12-08").length, 0);
});
test("시간 겹침은 같은 실제 날짜에 발생할 때만 거절한다", () => {
 assert.equal(slotsOverlap(slot, {...slot, from:"09:30"}),true);
 assert.equal(slotsOverlap(slot, {...slot, from:"10:00", to:"11:00"}),false);
 assert.equal(slotsOverlap(slot, {...slot, weekday:2}),false);
 assert.equal(slotsOverlap({...slot,endDate:"2026-12-08"},{...slot,startDate:"2026-12-08"}),false);
});
test("잘못된 날짜·요일·역순 시간과 과도한 조회 범위를 막는다", () => {
 const input = { title: slot.title, weekday: slot.weekday, from: slot.from, to: slot.to, startDate: slot.startDate, endDate: slot.endDate, memo: slot.memo };
 for (const change of [{weekday:7},{weekday:-1},{from:"10:00"},{endDate:"2026-11-30"},{startDate:"2026-02-30"},{startDate:"2026-12-01",endDate:"2026-12-02"}]) assert.equal(timetableInput.safeParse({...input,...change}).success,false);
 assert.throws(()=>timetableEntries([slot],"2026-01-01","2026-12-31"));
 assert.equal(timetableInput.safeParse(input).success,true);
});
test("주말 반복은 실제 토·일요일에만 표시하고 연말 경계도 넘는다", () => {
 const saturday={...slot,weekday:6}, sunday={...slot,weekday:0,endDate:"2027-01-04"};
 assert.deepEqual(timetableEntries([saturday],"2026-12-01","2026-12-31").map(e=>e.start),["2026-12-05","2026-12-12","2026-12-19","2026-12-26"]);
 const entries=timetableEntries([sunday],"2026-12-25","2027-01-04");
 assert.deepEqual(entries.map(e=>e.start),["2026-12-27","2027-01-03"]);
 assert.ok(entries.every(e=>e.note === "시간표 · 매주 일요일"));
 const {id,version,...input}=sunday;
 assert.ok(id && version);
 assert.equal(timetableInput.safeParse(input).success,true);
 assert.equal(slotsOverlap(saturday,sunday),false);
 assert.equal(slotsOverlap(sunday,{...sunday,from:"09:30"}),true);
});
test("프로필 길이·버전과 명시적인 탈퇴 동의를 검증한다", () => {
 const input={nickname:"모아",bio:"",tone:"lavender",version:"1"};
 assert.equal(profileInput.parse(input).version,1);
 assert.equal(profileInput.safeParse({...input,nickname:"가"}).success,false);
 assert.equal(profileInput.safeParse({...input,version:0}).success,false);
 assert.equal(withdrawalInput.safeParse({confirmation:"탈퇴",agree:"on",password:"abcdefghijkl"}).success,true);
 assert.equal(withdrawalInput.safeParse({confirmation:"탈퇴",password:"abcdefghijkl"}).success,false);
});
