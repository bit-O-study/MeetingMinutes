import { test } from "node:test";
import assert from "node:assert/strict";
import { plannerConflicts } from "./planner-conflicts";
import type { PlannerInput } from "./planner";
import type { CalendarEntry } from "./calendar-entries";
const input:PlannerInput={kind:"event",title:"약속",memo:"",mode:"fixed",date:"2026-12-06",startDate:null,endDate:null,from:"14:00",to:"15:00",allDay:false};
const entry:CalendarEntry={id:"planner:one",kind:"event",title:"기존 약속",layerId:"me",start:"2026-12-06",end:"2026-12-06",from:"14:30",to:"15:30",done:false,overdue:false,href:null,linkTitle:null,note:null,source:{type:"planner",id:"one",version:1}};
test("겹치는 일정만 알리고 자기 자신·인접 시간·다른 날짜는 제외한다",()=>{
  assert.equal(plannerConflicts(input,[entry]).length,1);
  assert.equal(plannerConflicts(input,[entry],"one").length,0);
  assert.equal(plannerConflicts(input,[{...entry,from:"15:00"}]).length,0);
  assert.equal(plannerConflicts(input,[{...entry,start:"2026-12-07",end:"2026-12-07"}]).length,0);
});
test("시간 미정·종일·완료 항목과 투표 후보는 충돌에서 제외한다",()=>{
  assert.equal(plannerConflicts({...input,allDay:true},[entry]).length,0);
  assert.equal(plannerConflicts({...input,from:null},[entry]).length,0);
  assert.equal(plannerConflicts(input,[{...entry,kind:"poll"},{...entry,done:true},{...entry,from:null,to:null}]).length,0);
  assert.equal(plannerConflicts(input,[{...entry,source:{type:"timetable",id:"one"}}],"one").length,1);
});
