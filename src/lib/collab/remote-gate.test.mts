import assert from "node:assert/strict";
import { test } from "node:test";
import { createRemoteGate, IDLE_MS } from "./remote-gate";

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

test("조합 중에는 상대 변경을 붙잡고 끝나면 받은 순서대로 반영한다", async () => {
  let composing = true;
  let at = Date.now();
  const gate = createRemoteGate();
  gate.attach({ isComposing: () => composing, lastEventAt: () => at, commit: () => assert.fail("입력 중에는 확정하지 않는다") });
  const seen = new Array<number>();
  gate.run(() => seen.push(1));
  gate.run(() => seen.push(2));
  await wait(60);
  assert.equal(seen.length, 0);
  composing = false;
  at = Date.now();
  gate.run(() => seen.push(3));
  assert.equal(seen.length, 0, "마지막 글자를 에디터가 읽기 전에는 넣지 않는다");
  await wait(120);
  assert.deepEqual(seen, [1, 2, 3]);
});

test("조합하지 않으면 바로 반영한다", () => {
  const gate = createRemoteGate();
  let count = 0;
  gate.run(() => count++);
  gate.attach({ isComposing: () => false, lastEventAt: () => 0, commit: () => {} });
  gate.run(() => count++);
  assert.equal(count, 2);
});

test("손을 멈춘 채 조합이 남아 있으면 글자를 한 번만 확정하고 반영한다", async () => {
  const start = Date.now() - IDLE_MS;
  let commits = 0;
  const gate = createRemoteGate();
  gate.attach({ isComposing: () => true, lastEventAt: () => start, commit: () => commits++ });
  let done = false;
  gate.run(() => { done = true; });
  await wait(150);
  assert.equal(done, true);
  assert.equal(commits, 1);
});

test("에디터가 사라지면 밀린 변경을 바로 반영하고, 방을 닫으면 버린다", () => {
  const busy = { isComposing: () => true, lastEventAt: () => Date.now(), commit: () => {} };
  const gate = createRemoteGate();
  let count = 0;
  gate.attach(busy);
  gate.run(() => count++);
  gate.attach(null);
  assert.equal(count, 1);
  gate.attach(busy);
  gate.run(() => count++);
  gate.clear();
  assert.equal(count, 1);
});
