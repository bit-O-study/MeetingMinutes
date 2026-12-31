import assert from "node:assert/strict";
import test from "node:test";
import { addressFrom } from "./client-address";

const from = (headers: Record<string, string>, vercel = false) => addressFrom(new Headers(headers), vercel);

test("Cloudflare를 거친 접속은 사람마다 따로 센다", () => {
  assert.equal(from({ "cf-ray": "x", "cf-connecting-ip": "203.0.113.7" }), "203.0.113.7");
  assert.equal(from({ "cf-ray": "x", "cf-connecting-ip": "2001:db8:1:2:aaaa::1" }), "2001:db8:1:2::/64");
  assert.equal(from({ "cf-ray": "x", "cf-connecting-ip": "2001:db8:1:2:bbbb:1:2:3" }), "2001:db8:1:2::/64");
  assert.equal(from({ "cf-ray": "x", "cf-connecting-ip": "2001:0db8::1" }), "2001:db8:0:0::/64");
});

test("누구나 적을 수 있는 헤더와 이상한 값은 믿지 않는다", () => {
  assert.equal(from({ "x-forwarded-for": "203.0.113.7" }), "local");
  assert.equal(from({ "cf-connecting-ip": "203.0.113.7" }), "local");
  assert.equal(from({ "cf-ray": "x", "cf-connecting-ip": "아무거나".length.toString() }), "local");
  assert.equal(from({ "cf-ray": "x", "cf-connecting-ip": "203.0.113.7" }, true), "unknown");
  assert.equal(from({ "x-vercel-forwarded-for": "198.51.100.1" }, true), "198.51.100.1");
});
