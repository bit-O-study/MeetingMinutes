import assert from "node:assert/strict";
import { test } from "node:test";
import { canBePremise, depths, isShaky, nodeFlags, placeConclusion, relatedIds, reviewList, rim, tidyLayout, wouldCycle, type Web, type WebNode } from "./reasoning";

const n = (id: string, kind: WebNode["kind"], extra: Partial<WebNode> = {}): WebNode => ({ id, kind, rejected: false, sourceCount: 0, ...extra });
// 보고서 시안과 같은 모양: M4 + C3 → C4 로 결론이 다시 전제가 된다.
const base = (): Web => ({
  nodes: [n("G", "goal"), n("M1", "major"), n("m1", "minor", { sourceCount: 1 }), n("C1", "conclusion"),
    n("M3", "major", { sourceCount: 1 }), n("m3", "minor", { sourceCount: 1 }), n("C3", "conclusion"), n("M4", "major", { sourceCount: 1 }), n("C4", "conclusion"),
    n("C5", "conclusion"), n("R1", "objection")],
  syllogisms: [{ id: "s1", majorId: "M1", minorId: "m1", conclusionId: "C1" }, { id: "s3", majorId: "M3", minorId: "m3", conclusionId: "C3" }, { id: "s4", majorId: "M4", minorId: "C3", conclusionId: "C4" }],
  objections: [{ objectionId: "R1", targetId: "m1" }],
});

test("출처 없는 전제는 가정, 추론 없는 결론은 근거 부족, 반론 대상은 반론 있음", () => {
  const web = base();
  assert.deepEqual(nodeFlags(web, "M1"), ["assumption"]);
  assert.deepEqual(nodeFlags(web, "C5"), ["unsupported"]);
  assert.deepEqual(nodeFlags(web, "m1"), ["objected"]);
  assert.deepEqual(nodeFlags(web, "C1"), []);
  // 목표·반론은 출처가 없어도 가정이 아니다
  assert.deepEqual(nodeFlags(web, "G"), []);
  assert.deepEqual(nodeFlags(web, "R1"), []);
});

test("전제를 거부하면 그 위의 결론이 사슬을 따라 흔들린다", () => {
  const web = base();
  web.nodes.find((x) => x.id === "m3")!.rejected = true;
  assert.equal(isShaky(web, "C3"), true);
  assert.equal(isShaky(web, "C4"), true, "C3을 전제로 쓴 C4도 흔들린다");
  assert.equal(isShaky(web, "C1"), false);
  assert.deepEqual(nodeFlags(web, "m3"), ["rejected"]);
});

test("결론을 받치는 추론이 하나라도 멀쩡하면 흔들리지 않는다", () => {
  const web = base();
  web.nodes.push(n("M9", "major", { sourceCount: 1 }), n("m9", "minor", { sourceCount: 1 }));
  web.syllogisms.push({ id: "s9", majorId: "M9", minorId: "m9", conclusionId: "C3" });
  web.nodes.find((x) => x.id === "m3")!.rejected = true;
  assert.equal(isShaky(web, "C3"), false);
  assert.equal(isShaky(web, "C4"), false);
});

test("순환과 같은 카드 두 번 쓰기를 막는다", () => {
  const web = base();
  assert.equal(wouldCycle(web, "C4", "m3", "M3"), true, "M3은 C4의 근거 사슬 안에 있다");
  assert.equal(wouldCycle(web, "M1", "M1", "C5"), true);
  assert.equal(wouldCycle(web, "M1", "m1", "M1"), true);
  assert.equal(wouldCycle(web, "C1", "C4", "C5"), false);
});

test("고른 카드의 근거 사슬과 그 위 결론, 반론을 함께 밝힌다", () => {
  const web = base();
  assert.deepEqual([...relatedIds(web, "C4")].sort(), ["C3", "C4", "M3", "M4", "m3"].sort());
  assert.deepEqual([...relatedIds(web, "m1")].sort(), ["C1", "R1", "m1"].sort());
  assert.ok(relatedIds(web, "M1").has("G"), "대전제는 목표와 이어진다");
});

test("점검 목록은 근거 부족부터, 정리됨은 문제로 세지 않는다", () => {
  const web = base();
  web.nodes.find((x) => x.id === "C1")!.tidied = true;
  const list = reviewList(web);
  assert.equal(list[0].flag, "unsupported");
  assert.ok(!list.some((x) => x.flag === "tidied"));
});

test("전제가 될 수 있는 카드는 대전제·소전제·결론뿐", () => {
  assert.deepEqual((["goal", "major", "minor", "conclusion", "objection"] as const).filter(canBePremise), ["major", "minor", "conclusion"]);
});

test("깊이: 결론은 전제보다 바깥, 결론 위의 결론은 더 바깥", () => {
  const d = depths(base());
  assert.equal(d.get("G"), 0);
  assert.equal(d.get("M1"), 1);
  assert.equal(d.get("C1"), 3);
  assert.equal(d.get("C4"), 4);
  assert.equal(d.get("R1"), 3, "반론은 대상보다 한 고리 바깥");
});

test("정돈은 같은 고리의 카드를 겹치지 않게 벌리고 목표를 가운데 둔다", () => {
  const web = base();
  const boxes = new Map(web.nodes.map((x, i) => [x.id, { x: x.kind === "goal" ? -120 : 10 + i, y: x.kind === "goal" ? -40 : 0, w: 220, h: 80 }]));
  const pos = tidyLayout(web, boxes);
  assert.deepEqual(pos.get("G"), { x: -120, y: -40 }, "목표는 제자리(가운데)에 남는다");
  const ring1 = ["M1", "M3", "M4"].map((id) => pos.get(id)!);
  for (let i = 0; i < ring1.length; i++) for (let j = i + 1; j < ring1.length; j++) {
    const a = ring1[i], b = ring1[j];
    assert.ok(Math.abs(a.x - b.x) >= 220 || Math.abs(a.y - b.y) >= 80, "같은 고리 카드가 겹친다");
  }
  for (const p of pos.values()) assert.equal(Math.abs(p.x % 8), 0, "8px 격자에 붙는다");
});

test("새 결론은 두 전제보다 목표에서 멀리 놓인다", () => {
  const a = { x: 100, y: 0, w: 200, h: 80 }, b = { x: 300, y: 100, w: 200, h: 80 };
  const [x, y] = placeConclusion(a, b);
  assert.ok(Math.hypot(x, y) > Math.hypot(400, 90));
});

test("선은 카드 테두리에서 시작한다", () => {
  const [x, y] = rim({ x: 0, y: 0, w: 100, h: 50 }, 500, 25, 0);
  assert.equal(x, 100);
  assert.equal(y, 25);
});
