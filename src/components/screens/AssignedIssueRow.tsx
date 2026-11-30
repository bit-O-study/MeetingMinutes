import { ListRow } from "@/components/ui/ListRow";
import { ISSUE_STATUSES } from "@/lib/issue-labels";
import type { issues } from "@/lib/db/schema";

export function AssignedIssueRow({ issue, spaceName }: { issue: typeof issues.$inferSelect; spaceName: string }) {
  return (
    <ListRow
      href={`/s/${issue.spaceId}?tab=issues&issue=${issue.id}#issue-${issue.id}`}
      title={issue.title}
      sub={`${spaceName} · 이슈`}
      trailing={<span className="rounded-md bg-accent-soft px-2 py-0.5 font-medium text-accent">{ISSUE_STATUSES[issue.status]}</span>}
    />
  );
}
