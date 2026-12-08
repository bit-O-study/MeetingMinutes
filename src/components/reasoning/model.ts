/**
 * 캔버스·패널·보드가 같이 쓰는 화면 쪽 모델. 서버 데이터(ReasonWebData)를 판정 계산용 Web으로
 * 바꾸고, 새 카드를 낙관적으로 만들 때의 기본값을 한 곳에 둔다.
 */
import type { ReasonFeature, ReasonNode, ReasonWebData } from "@/lib/actions/reasoning";
import { snap, type Flag, type ReasonKind, type Web } from "@/lib/reasoning";

export type Nodes = Record<string, ReasonNode>;
export type State = { nodes: Nodes; syllogisms: ReasonWebData["syllogisms"]; objections: ReasonWebData["objections"]; pages: string[] };

export const CARD_W: Record<ReasonKind, number> = { goal: 256, major: 224, minor: 224, conclusion: 240, objection: 216 };
export const KIND_COLOR: Record<ReasonKind, string> = {
  goal: "var(--ink)", major: "var(--accent)", minor: "var(--ink-3)", conclusion: "var(--accent)", objection: "var(--danger)",
};
export const FLAG_TONE: Record<Flag, "warn" | "danger" | "ok"> = {
  rejected: "danger", assumption: "warn", unsupported: "warn", shaky: "warn", objected: "danger", tidied: "ok",
};
export const PRIORITY_LABEL = { high: "높음", normal: "보통", low: "낮음" } as const;
export const SOURCE_LABEL = { note: "노트", issue: "이슈", message: "대화" } as const;

export function toState(d: ReasonWebData): State {
  return { nodes: Object.fromEntries(d.nodes.map((n) => [n.id, n])), syllogisms: d.syllogisms, objections: d.objections, pages: d.pages };
}

export function toWeb(s: State): Web {
  return {
    nodes: Object.values(s.nodes).map((n) => ({ id: n.id, kind: n.kind, rejected: n.rejected, sourceCount: n.sources.length, tidied: n.feature?.status === "tidied" })),
    syllogisms: s.syllogisms,
    objections: s.objections,
  };
}

export const emptyFeature = (title: string): ReasonFeature => ({
  title, page: "", priority: "normal", scopeIn: "", scopeOut: "", status: "draft", version: 1, criteria: [], issues: { total: 0, closed: 0 },
});

/** 화면에 먼저 그릴 새 카드. 서버도 같은 id로 저장하므로 응답을 기다리지 않는다. */
export function newCard(kind: ReasonKind, body: string, cx: number, cy: number, title?: string): ReasonNode {
  const w = CARD_W[kind];
  return {
    id: crypto.randomUUID(), kind, body, x: snap(cx - w / 2), y: snap(cy - 44), w, h: null, rejected: false, version: 1, sources: [],
    feature: kind === "conclusion" ? emptyFeature((title ?? Array.from(body).slice(0, 40).join("")).trim()) : null,
  };
}

export const nodeTitle = (n: ReasonNode) => (n.feature ? n.feature.title || "이름 없는 기능" : n.body);
