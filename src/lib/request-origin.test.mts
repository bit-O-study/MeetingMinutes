import assert from "node:assert/strict";
import { test } from "node:test";
import { isOwnOrigin } from "./request-origin.js";
import { isUuid } from "./limits.js";

const request = (origin?: string, host = "127.0.0.1:4191") =>
  new Request("http://127.0.0.1:4191/api/notes/x/attachments", { method: "POST", headers: { host, ...(origin ? { origin } : {}) } });

test("공개 주소로 들어온 사진 업로드를 막지 않는다", () => {
  // 회귀: 자체 서버에서는 request.url이 내부 주소라 모든 업로드가 403이었다.
  assert.equal(isOwnOrigin(request("https://memo.example.com"), "https://memo.example.com/"), true);
  assert.equal(isOwnOrigin(request("http://localhost:3141", "localhost:3141"), undefined), true);
});
test("다른 사이트와 Origin 없는 요청은 막는다", () => {
  assert.equal(isOwnOrigin(request("https://evil.example"), "https://memo.example.com"), false);
  assert.equal(isOwnOrigin(request(), "https://memo.example.com"), false);
  assert.equal(isOwnOrigin(request("https://evil.example"), "잘못된 설정"), false);
});
test("주소의 id 모양을 확인한다", () => {
  assert.equal(isUuid("0f8fad5b-d9cb-469f-a165-70867728950e"), true);
  for (const bad of ["abc", "", null, "0f8fad5b-d9cb-469f-a165-70867728950e' or 1=1"]) assert.equal(isUuid(bad), false);
});
