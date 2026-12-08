import "./load-env.mjs";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { eq } from "drizzle-orm";
import { chromium, expect, type Browser } from "@playwright/test";
import { db, sql } from "../src/lib/db";
import { users, sessions, personalTimetable } from "../src/lib/db/schema";
import { hashSessionToken } from "../src/lib/token-store";
import { todayInSeoul } from "../src/lib/utils";
import { addDays } from "../src/lib/calendar-dates";
import { mondayOf } from "../src/lib/timetable-grid";

const base=process.env.PLANNER_TEST_URL || "http://127.0.0.1:3292";
const userId=randomUUID(), today=todayInSeoul(), monday=mondayOf(today), output=".data/timetable-grid";
let browser:Browser|undefined;
try {
  await mkdir(output,{recursive:true});
  await db.insert(users).values({id:userId,name:"시간표 점검",email:`timetable-${userId}@example.invalid`});
  const examples=[
    ["자료구조",1,"09:00","10:30","공학관 201호"], ["디자인의 이해",2,"10:00","12:00","디자인관 302호"],
    ["자료구조",3,"09:00","10:30","공학관 201호"], ["영어 회화",4,"11:00","12:30","인문관 101호"],
    ["팀 프로젝트",5,"14:00","16:00","도서관 스터디룸"], ["알고리즘",1,"13:00","15:00","온라인"],
  ] as const;
  await db.insert(personalTimetable).values(examples.map(([title,weekday,from,to,memo])=>({id:randomUUID(),ownerId:userId,title,weekday,from,to,memo,startDate:monday,endDate:addDays(monday,90)})));
  await db.insert(personalTimetable).values({id:randomUUID(),ownerId:userId,title:"다음 학기 수업",weekday:1,from:"09:00",to:"10:00",memo:"",startDate:addDays(monday,98),endDate:addDays(monday,140)});
  const token=randomBytes(32).toString("hex");
  await db.insert(sessions).values({sessionToken:hashSessionToken(token),userId,expires:new Date(Date.now()+3600000)});
  browser=await chromium.launch({channel:"msedge",headless:true});
  const context=await browser.newContext({viewport:{width:1440,height:1000}});
  await context.addInitScript("window.__name = (fn) => fn");
  await context.addCookies(["authjs.session-token","__Secure-authjs.session-token"].map(name=>({name,value:token,domain:new URL(base).hostname,path:"/",httpOnly:true,secure:name.startsWith("__Secure-"),sameSite:"Lax" as const})));
  const page=await context.newPage();page.setDefaultTimeout(15000);
  const errors:string[]=[];page.on("pageerror",error=>errors.push(error.message));
  const go=async(path:string)=>{await page.goto(base+path,{waitUntil:"networkidle",timeout:60000});};
  await go("/calendar/timetable");
  const board=page.getByRole("region",{name:"주간 시간표"});
  await expect(board.getByRole("button",{name:/자료구조.*수정/})).toHaveCount(2);
  await expect(board.getByRole("button",{name:/다음 학기/})).toHaveCount(0);
  await board.getByRole("button",{name:"화요일 13:00 시간 추가",exact:true}).click();
  let dialog=page.getByRole("dialog");
  await expect(dialog.getByLabel("시작 시간",{exact:true})).toHaveValue("13:00");
  await expect(dialog.getByLabel("종료 시간",{exact:true})).toHaveValue("13:30");
  await expect(dialog.getByLabel("요일",{exact:true})).toHaveValue("2");
  await dialog.getByLabel("이름",{exact:true}).fill("격자에서 만든 수업");
  await dialog.getByRole("button",{name:"캘린더에 적용",exact:true}).click();
  await expect(dialog).toHaveCount(0);
  await expect(board.getByRole("button",{name:/격자에서 만든 수업.*수정/})).toBeVisible();
  console.log("PASS 실제 주 필터 · 빈 칸 선택 · 요일/시간 자동 입력 · DB 저장");

  const start=board.getByRole("button",{name:"수요일 14:00 시간 추가",exact:true});
  await start.scrollIntoViewIfNeeded();
  const bounds=await start.boundingBox();assert.ok(bounds);
  await page.mouse.move(bounds.x+bounds.width/2,bounds.y+10);await page.mouse.down();
  await page.mouse.move(bounds.x+bounds.width/2,bounds.y+100,{steps:8});await page.mouse.up();
  dialog=page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel("시작 시간",{exact:true})).toHaveValue("14:00");
  await expect(dialog.getByLabel("종료 시간",{exact:true})).toHaveValue("15:30");
  await dialog.getByLabel("이름",{exact:true}).fill("드래그한 수업");
  await dialog.getByRole("button",{name:"캘린더에 적용",exact:true}).click();await expect(dialog).toHaveCount(0);
  await board.getByRole("button",{name:/드래그한 수업.*수정/}).click();
  dialog=page.getByRole("dialog");
  await dialog.getByRole("button",{name:"다른 시간으로 복사",exact:true}).click();
  await dialog.getByRole("button",{name:"캘린더에 적용",exact:true}).click();
  await expect(dialog.getByRole("alert")).toContainText("겹치는 시간표");
  await dialog.getByLabel("요일",{exact:true}).selectOption("4");
  await dialog.getByRole("button",{name:"캘린더에 적용",exact:true}).click();await expect(dialog).toHaveCount(0);
  await expect(board.getByRole("button",{name:/드래그한 수업.*수정/})).toHaveCount(2);
  console.log("PASS 마우스 드래그 · 블록 편집 · 다른 요일 복사 · 시간 겹침 차단");

  await go("/calendar/timetable");
  await board.getByRole("button",{name:"화요일 09:00 시간 추가",exact:true}).focus();
  await page.keyboard.press("ArrowDown");await page.keyboard.press("Enter");
  dialog=page.getByRole("dialog");
  await expect(dialog.getByLabel("시작 시간",{exact:true})).toHaveValue("09:30");
  await dialog.getByRole("button",{name:"취소",exact:true}).click();
  await page.getByLabel("주말 표시",{exact:true}).check();
  await board.getByRole("button",{name:"토요일 09:00 시간 추가",exact:true}).click();
  dialog=page.getByRole("dialog");
  await dialog.getByLabel("이름",{exact:true}).fill("주말 스터디");
  await dialog.getByRole("button",{name:"캘린더에 적용",exact:true}).click();await expect(dialog).toHaveCount(0);
  await page.reload({waitUntil:"networkidle"});
  await expect(board.getByRole("button",{name:/주말 스터디.*수정/})).toBeVisible();
  console.log("PASS 키보드 격자 탐색 · 주말 등록 · 새로고침 후 유지");

  for(const width of [1440,768,390,320]) {
    await page.setViewportSize({width,height:width<768?740:1000});
    await go("/calendar/timetable");
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.screenshot({path:`${output}/timetable-${width}.png`,fullPage:true});
    if(width===320){await board.getByRole("button",{name:/주말 스터디.*수정/}).click();await expect(page.getByRole("dialog")).toBeVisible();const apply=await page.getByRole("dialog").getByRole("button",{name:"캘린더에 적용",exact:true}).boundingBox();await page.screenshot({path:`${output}/edit-320.png`,fullPage:true});assert.ok(apply && apply.y>=0 && apply.y+apply.height<=740,`적용 버튼이 화면 안에 있어야 한다: ${JSON.stringify(apply)}`);await page.keyboard.press("Escape");}
  }
  await page.evaluate(()=>document.documentElement.dataset.theme="dark");
  await page.screenshot({path:`${output}/timetable-dark-320.png`,fullPage:true});
  await page.setViewportSize({width:1440,height:1000});
  await go("/");
  await expect(page.locator('img[src*="moa-week-v1"]')).toBeVisible();
  await page.screenshot({path:`${output}/home-1440.png`,fullPage:true});
  await context.clearCookies();await go("/login");
  await page.screenshot({path:`${output}/login-1440.png`,fullPage:true});
  assert.deepEqual(errors,[]);
  console.log("PASS 4개 화면 크기 · 다크 모드 · 브랜드 이미지 · 브라우저 오류 없음");
} finally {
  await browser?.close();
  await db.delete(users).where(eq(users.id,userId));
  await sql.end();
  console.log("임시 시간표 검증 데이터 정리 완료");
}
