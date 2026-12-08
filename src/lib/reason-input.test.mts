import assert from "node:assert/strict";
import { test } from "node:test";
import { addCardsInput, featureInput, likePattern, moveNodesInput, updateCriterionInput } from "./reason-input";

const S = "00000000-0000-4000-8000-000000000001";
const A = "00000000-0000-4000-8000-00000000000a";
const card = { id: A, kind: "major", body: " 원칙 ", x: 0, y: 0, w: 220 };

test("카드는 문장을 다듬고, 목표 카드와 모르는 필드를 거부한다", () => {
  const ok = addCardsInput.parse({ spaceId: S, nodes: [card] });
  assert.equal(ok.nodes[0].body, "원칙");
  assert.equal(addCardsInput.safeParse({ spaceId: S, nodes: [{ ...card, kind: "goal" }] }).success, false);
  assert.equal(addCardsInput.safeParse({ spaceId: S, nodes: [{ ...card, createdBy: A }] }).success, false);
  assert.equal(addCardsInput.safeParse({ spaceId: S, nodes: [] }).success, false, "빈 요청");
  assert.equal(addCardsInput.safeParse({ spaceId: S, nodes: [{ ...card, body: "x".repeat(301) }] }).success, false);
  assert.equal(addCardsInput.safeParse({ spaceId: S, nodes: [card, card, card, card] }).success, false, "한 번에 세 장까지");
});

test("위치는 유한한 범위, 크기는 DB와 같은 범위만 받는다", () => {
  const move = (patch: object) => moveNodesInput.safeParse({ spaceId: S, moves: [{ id: A, x: 0, y: 0, w: 220, h: null, ...patch }] }).success;
  assert.equal(move({}), true);
  assert.equal(move({ x: Infinity }), false);
  assert.equal(move({ w: 100 }), false);
  assert.equal(move({ h: 30 }), false);
});

test("기능 정리는 우선순위·상태를 정해진 값만 받는다", () => {
  const base = { spaceId: S, nodeId: A, version: 1, title: "기능", page: "", priority: "high", scopeIn: "", scopeOut: "", status: "tidied" };
  assert.equal(featureInput.safeParse(base).success, true);
  assert.equal(featureInput.safeParse({ ...base, status: "approved" }).success, false, "확정 상태는 없다");
  assert.equal(featureInput.safeParse({ ...base, title: " " }).success, false);
});

test("완료 기준 수정은 바꿀 내용이 있어야 한다", () => {
  assert.equal(updateCriterionInput.safeParse({ spaceId: S, id: A }).success, false);
  assert.equal(updateCriterionInput.safeParse({ spaceId: S, id: A, met: true }).success, true);
});

test("검색어의 LIKE 와일드카드는 글자로 찾는다", () => {
  assert.equal(likePattern(" 100%_a\\ "), "%100\\%\\_a\\\\%");
});
