import assert from "node:assert/strict";
import { test } from "node:test";
import { createPreferenceStore } from "./browser-preferences";

test("저장소가 차단돼도 필터를 바꾸고 다시 켤 수 있다", () => {
  const store = createPreferenceStore(() => { throw new Error("차단"); });
  assert.equal(store.read("calendar"), "");
  store.write("calendar", "me");
  assert.equal(store.read("calendar"), "me");
  store.write("calendar", "");
  assert.equal(store.read("calendar"), "");
});
test("용량 오류 후 복구와 다른 탭의 변경을 모두 반영한다", () => {
  let fail = true;
  const data = new Map<string,string>([["calendar", "old"]]);
  const store = createPreferenceStore(() => ({getItem: key => data.get(key) ?? null, setItem: (key,value) => { if(fail) throw new Error("용량"); data.set(key,value); }}));
  assert.equal(store.read("calendar"), "old");
  store.write("calendar", "me");
  assert.equal(store.read("calendar"), "me");
  fail = false;
  assert.equal(store.read("calendar"), "me");
  assert.equal(data.get("calendar"), "me");
  data.set("calendar", "other-tab");
  assert.equal(store.read("calendar"), "other-tab");
});
