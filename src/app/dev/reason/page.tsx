import { notFound } from "next/navigation";

import { ReasonWeb } from "@/components/reasoning/ReasonWeb";
import type { ReasonNode, ReasonWebData } from "@/lib/actions/reasoning";

/**
 * 개발 전용: 논리 거미줄 캔버스 미리보기. 로그인 없이 화면 동작(끌기·확대·편집·정돈)을 본다.
 * 서버 액션은 권한 검사에서 막히므로 저장은 되지 않는다 — 화면 확인용이다.
 */
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const card = (n: number, kind: ReasonNode["kind"], body: string, x: number, y: number, extra: Partial<ReasonNode> = {}): ReasonNode => ({
  id: id(n), kind, body, x, y, w: kind === "goal" ? 256 : kind === "conclusion" ? 240 : 224, h: null, rejected: false, version: 1, sources: [], feature: null, ...extra,
});
const feature = (title: string, page: string, extra: Partial<NonNullable<ReasonNode["feature"]>> = {}): NonNullable<ReasonNode["feature"]> => ({
  title, page, priority: "normal", scopeIn: "", scopeOut: "", status: "draft", version: 1, criteria: [], issues: { total: 0, closed: 0 }, ...extra,
});

const SAMPLE: ReasonWebData = {
  nodes: [
    card(1, "goal", "스터디 회의 기록이 다음 행동으로 이어지게 한다", -128, -48),
    card(2, "major", "결정이 담당자 없이 남으면 실행되지 않는다", -460, -260, { sources: [{ kind: "note", targetId: id(90), label: "11월 회고" }] }),
    card(3, "minor", "지난 회의 결정 7개 중 4개가 담당자 없이 끝났다", -470, 60),
    card(4, "conclusion", "회의 중 결정을 바로 할 일로 바꾸는 기능이 필요하다", -120, 200, {
      feature: feature("결정 → 할 일 변환", "노트 편집", { priority: "high", criteria: [{ id: id(80), body: "결정 문장을 고르면 할 일이 생긴다", met: true }, { id: id(81), body: "담당자를 바로 지정할 수 있다", met: false }] }),
    }),
    card(5, "major", "흩어진 기록은 다시 찾지 않는다", 230, -260),
    card(6, "minor", "회의록·채팅·이슈가 서로 다른 화면에 있다", 260, 40, { rejected: true }),
    card(7, "conclusion", "한 화면에서 프로젝트 기록을 모아 보는 기능", 300, 260, { feature: feature("프로젝트 타임라인", "프로젝트 홈") }),
    card(8, "objection", "반론: 할 일이 너무 많아지면 오히려 무시된다", -470, 330),
  ],
  syllogisms: [
    { id: id(50), majorId: id(2), minorId: id(3), conclusionId: id(4) },
    { id: id(51), majorId: id(5), minorId: id(6), conclusionId: id(7) },
  ],
  objections: [{ objectionId: id(8), targetId: id(4) }],
  pages: ["노트 편집", "프로젝트 홈"],
};

export default function PreviewReasonPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <div className="flex h-dvh flex-col">
      <ReasonWeb spaceId={id(999)} spaceName="개발 스터디" initial={SAMPLE} />
    </div>
  );
}
