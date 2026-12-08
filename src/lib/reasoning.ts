/**
 * 논리 거미줄의 판정과 배치 계산 (docs/REASON-WEB.md).
 *
 * 서버 액션과 캔버스가 같은 계산을 쓰도록 순수 함수로만 둔다. DB·React를 import 하지 말 것 —
 * 클라이언트 번들에 들어간다.
 *
 * 판정(가정·근거 부족·흔들림·반론 있음)은 저장하지 않는다. 지연을 상태값으로 두지 않는 원칙 3과
 * 같은 이유다: 전제 하나를 거부하면 그 위에 선 결론이 모두 바로 바뀌어야 하는데, 저장해 두면
 * 갱신을 빠뜨린 곳에서 반드시 어긋난다.
 */

export type ReasonKind = "goal" | "major" | "minor" | "conclusion" | "objection";

export type WebNode = {
  id: string;
  kind: ReasonKind;
  rejected: boolean;
  /** 출처 수. 0이면 전제는 "가정" */
  sourceCount: number;
  tidied?: boolean;
};
export type WebSyllogism = { id: string; majorId: string; minorId: string; conclusionId: string };
export type WebObjection = { objectionId: string; targetId: string };
export type Web = { nodes: WebNode[]; syllogisms: WebSyllogism[]; objections: WebObjection[] };

export type Flag = "rejected" | "assumption" | "unsupported" | "shaky" | "objected" | "tidied";

export const FLAG_LABEL: Record<Flag, string> = {
  rejected: "거부됨",
  assumption: "가정",
  unsupported: "근거 부족",
  shaky: "흔들림",
  objected: "반론 있음",
  tidied: "정리됨",
};
/** 점검 목록 순서. 고칠 게 큰 것부터. */
export const FLAG_ORDER: Flag[] = ["unsupported", "shaky", "objected", "rejected", "assumption"];

export const KIND_LABEL: Record<ReasonKind, string> = {
  goal: "목표",
  major: "대전제",
  minor: "소전제",
  conclusion: "결론 · 기능",
  objection: "반론",
};

/** 삼단논법의 전제가 될 수 있는 카드. 결론도 다음 추론의 전제가 된다 — 그래서 거미줄이다. */
export function canBePremise(kind: ReasonKind): boolean {
  return kind === "major" || kind === "minor" || kind === "conclusion";
}

const index = (web: Web) => new Map(web.nodes.map((n) => [n.id, n]));

/**
 * 결론이 흔들리는가. 결론을 받치는 추론이 **모두** 깨졌을 때만 흔들린다.
 * 추론 하나라도 멀쩡하면 결론은 서 있다. 추론이 없는 결론은 "근거 부족"이지 흔들림이 아니다.
 */
export function isShaky(web: Web, id: string, byId = index(web), seen = new Set<string>()): boolean {
  const node = byId.get(id);
  if (!node || node.kind !== "conclusion" || seen.has(id)) return false;
  seen.add(id);
  const supports = web.syllogisms.filter((s) => s.conclusionId === id);
  if (!supports.length) return false;
  return supports.every((s) =>
    [s.majorId, s.minorId].some((p) => byId.get(p)?.rejected || isShaky(web, p, byId, new Set(seen))),
  );
}

export function nodeFlags(web: Web, id: string): Flag[] {
  const byId = index(web);
  const node = byId.get(id);
  if (!node) return [];
  const flags: Flag[] = [];
  if (node.rejected) flags.push("rejected");
  if ((node.kind === "major" || node.kind === "minor") && node.sourceCount === 0) flags.push("assumption");
  if (node.kind === "conclusion" && !web.syllogisms.some((s) => s.conclusionId === id)) flags.push("unsupported");
  if (isShaky(web, id, byId)) flags.push("shaky");
  if (web.objections.some((o) => o.targetId === id)) flags.push("objected");
  if (node.tidied) flags.push("tidied");
  return flags;
}

/** 점검 패널에 띄울 것. 정리됨은 문제가 아니므로 뺀다. */
export function reviewList(web: Web): { id: string; flag: Flag }[] {
  const out: { id: string; flag: Flag }[] = [];
  for (const n of web.nodes) for (const flag of nodeFlags(web, n.id)) if (flag !== "tidied") out.push({ id: n.id, flag });
  return out.sort((a, b) => FLAG_ORDER.indexOf(a.flag) - FLAG_ORDER.indexOf(b.flag));
}

/** 카드를 고르면 함께 밝힐 것: 위로는 근거 사슬과 반론, 아래로는 그 카드 위에 선 결론. */
export function relatedIds(web: Web, id: string): Set<string> {
  const byId = index(web);
  const out = new Set([id]);
  const up = (x: string) => {
    for (const s of web.syllogisms) if (s.conclusionId === x) for (const p of [s.majorId, s.minorId]) if (!out.has(p)) { out.add(p); up(p); }
    for (const o of web.objections) if (o.targetId === x) out.add(o.objectionId);
  };
  const down = (x: string) => {
    for (const s of web.syllogisms) if ((s.majorId === x || s.minorId === x) && !out.has(s.conclusionId)) { out.add(s.conclusionId); down(s.conclusionId); }
    for (const o of web.objections) if (o.objectionId === x) out.add(o.targetId);
  };
  up(id);
  down(id);
  const node = byId.get(id);
  const goal = web.nodes.find((n) => n.kind === "goal");
  if (goal && node?.kind === "major") out.add(goal.id);
  if (node?.kind === "goal") for (const n of web.nodes) if (n.kind === "major") out.add(n.id);
  return out;
}

/**
 * 이 추론을 저장하면 순환이 생기는가. 결론이 전제의 근거 사슬 안에 이미 있으면 순환이다
 * ("A라서 B, B라서 A"). 같은 카드를 두 칸에 쓰는 것도 막는다.
 */
export function wouldCycle(web: Web, majorId: string, minorId: string, conclusionId: string): boolean {
  if (majorId === minorId || conclusionId === majorId || conclusionId === minorId) return true;
  const seen = new Set<string>();
  const stack = [majorId, minorId];
  while (stack.length) {
    const x = stack.pop()!;
    if (x === conclusionId) return true;
    if (seen.has(x)) continue;
    seen.add(x);
    for (const s of web.syllogisms) if (s.conclusionId === x) stack.push(s.majorId, s.minorId);
  }
  return false;
}

/* ── 배치 ─────────────────────────────────────────────────── */

export type Box = { x: number; y: number; w: number; h: number };
export const center = (b: Box): [number, number] => [b.x + b.w / 2, b.y + b.h / 2];
// `|| 0`: -0이 DB와 JSON을 오가며 0과 다른 값처럼 비교되는 일을 막는다.
export const snap = (v: number, grid = 8) => Math.round(v / grid) * grid || 0;

/** 목표에서 얼마나 떨어진 고리에 놓일지. 목표 0, 원칙 1, 관찰 2, 결론은 전제보다 바깥. */
export function depths(web: Web): Map<string, number> {
  const byId = index(web);
  const memo = new Map<string, number>();
  const visit = (id: string, path: Set<string>): number => {
    const known = memo.get(id);
    if (known != null) return known;
    const node = byId.get(id);
    if (!node || path.has(id)) return 3;
    path.add(id);
    let d: number;
    if (node.kind === "goal") d = 0;
    else if (node.kind === "major") d = 1;
    else if (node.kind === "minor") d = 2;
    else if (node.kind === "objection") {
      const target = web.objections.find((o) => o.objectionId === id)?.targetId;
      d = target && byId.has(target) ? visit(target, path) + 1 : 3;
    } else {
      const premises = web.syllogisms.filter((s) => s.conclusionId === id).flatMap((s) => [s.majorId, s.minorId]).filter((p) => byId.has(p));
      d = premises.length ? Math.max(3, ...premises.map((p) => visit(p, path) + 1)) : 3;
    }
    path.delete(id);
    memo.set(id, d);
    return d;
  };
  for (const n of web.nodes) visit(n.id, new Set());
  return memo;
}

/**
 * 정돈: 깊이별 동심 타원에 다시 놓되, 지금 목표 기준 방향(각도)은 지킨다.
 * 사람이 손으로 잡아 둔 방향 감각을 버리지 않으려고 처음부터 다시 배치하지 않는다.
 * 같은 고리에서 카드가 겹치면 각도를 밀어내고, 한 바퀴로 모자라면 고리를 키운다.
 */
export function tidyLayout(web: Web, boxes: Map<string, Box>, ring = { x: 250, y: 185 }, gapPx = 260): Map<string, { x: number; y: number }> {
  const out = new Map<string, { x: number; y: number }>();
  const d = depths(web);
  const goal = web.nodes.find((n) => n.kind === "goal" && boxes.has(n.id));
  const origin = goal ? center(boxes.get(goal.id)!) : [0, 0];
  const rings = new Map<number, string[]>();
  for (const n of web.nodes) {
    if (n.id === goal?.id || !boxes.has(n.id)) continue;
    const k = Math.max(1, d.get(n.id) ?? 3);
    rings.set(k, [...(rings.get(k) ?? []), n.id]);
  }
  for (const [k, ids] of rings) {
    let rx = k * ring.x, ry = k * ring.y;
    const angle = new Map(ids.map((id) => {
      const [cx, cy] = center(boxes.get(id)!);
      return [id, Math.atan2((cy - origin[1]) / ring.y, (cx - origin[0]) / ring.x)];
    }));
    ids.sort((a, b) => angle.get(a)! - angle.get(b)!);
    const gap = gapPx / rx;
    const need = gap * ids.length;
    if (need > Math.PI * 2) { const grow = need / (Math.PI * 2); rx *= grow; ry *= grow; }
    const step = gapPx / rx;
    let prev = -Infinity;
    for (const id of ids) {
      let a = angle.get(id)!;
      if (a < prev + step) a = prev + step;
      prev = a;
      const b = boxes.get(id)!;
      out.set(id, { x: snap(origin[0] + rx * Math.cos(a) - b.w / 2), y: snap(origin[1] + ry * Math.sin(a) - b.h / 2) });
    }
  }
  if (goal) { const b = boxes.get(goal.id)!; out.set(goal.id, { x: snap(origin[0] - b.w / 2), y: snap(origin[1] - b.h / 2) }); }
  return out;
}

/** "그래서?"로 만든 결론 자리: 두 전제의 가운데에서 목표 반대쪽(바깥)으로. */
export function placeConclusion(a: Box, b: Box, origin: [number, number] = [0, 0]): [number, number] {
  const [ax, ay] = center(a), [bx, by] = center(b);
  const mx = (ax + bx) / 2 - origin[0], my = (ay + by) / 2 - origin[1];
  const len = Math.hypot(mx, my) || 1;
  const r = Math.max(len + 300, 560);
  return [origin[0] + (mx / len) * r, origin[1] + (my / len) * r * 0.72];
}

/** "왜?"로 붙일 두 전제 자리: 결론에서 목표 쪽(안쪽)으로 들어가 좌우로 벌린다. */
export function placeWhy(c: Box, origin: [number, number] = [0, 0]): [[number, number], [number, number]] {
  const [cx0, cy0] = center(c);
  const cx = cx0 - origin[0], cy = cy0 - origin[1];
  const len = Math.hypot(cx, cy) || 1;
  const ix = cx - (cx / len) * 320, iy = cy - (cy / len) * 230;
  const px = (-cy / len) * 170, py = (cx / len) * 120;
  return [[origin[0] + ix + px, origin[1] + iy + py], [origin[0] + ix - px, origin[1] + iy - py]];
}

/** 상자 테두리에서 점 쪽으로 나가는 지점. 선이 카드 밑으로 파고들지 않게 한다. */
export function rim(b: Box, px: number, py: number, gap = 4): [number, number] {
  const [cx, cy] = center(b);
  const dx = px - cx, dy = py - cy;
  if (!dx && !dy) return [cx, cy];
  const s = Math.min((b.w / 2 + gap) / Math.abs(dx || 1e-6), (b.h / 2 + gap) / Math.abs(dy || 1e-6));
  return s >= 1 ? [cx, cy] : [cx + dx * s, cy + dy * s];
}

/** 합류점(∴): 두 전제의 가운데에서 결론 쪽으로 55% 간 곳. */
export function junction(a: Box, b: Box, c: Box): [number, number] {
  const [ax, ay] = center(a), [bx, by] = center(b), [cx, cy] = center(c);
  const mx = (ax + bx) / 2, my = (ay + by) / 2;
  return [mx + (cx - mx) * 0.55, my + (cy - my) * 0.55];
}
