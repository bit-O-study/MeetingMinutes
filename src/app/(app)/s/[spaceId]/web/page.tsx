/**
 * 기획 거미줄 — 담당: CLAUDE (docs/REASON-WEB.md)
 *
 * 삼단논법으로 "왜 이 기능이 필요한가"를 쌓아 가는 프로젝트별 캔버스.
 * 권한은 스페이스 하나로만 본다(원칙 1). 없는 프로젝트와 권한 없는 프로젝트는 같은 404(원칙 6).
 */
import type { Metadata } from "next";
import { ReasonWeb } from "@/components/reasoning/ReasonWeb";
import { PROJECT_SCOPE_CLASS, projectColor } from "@/components/ui/projectColor";
import { requireSpaceMember } from "@/lib/access";
import { getReasonWeb } from "@/lib/actions/reasoning";

export const metadata: Metadata = { title: "기획 거미줄" };

export default async function ReasonWebPage({ params }: PageProps<"/s/[spaceId]/web">) {
  const { spaceId } = await params;
  const { space } = await requireSpaceMember(spaceId);
  const initial = await getReasonWeb(space.id);
  return (
    <div className={`flex min-h-0 flex-1 flex-col ${PROJECT_SCOPE_CLASS[projectColor(space.id)]}`}>
      <ReasonWeb spaceId={space.id} spaceName={space.name} initial={initial} />
    </div>
  );
}
