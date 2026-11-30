import { assignedIssues } from "@/components/screens/assigned-issues";
import { ListBox, ListRow } from "@/components/ui/ListRow";
import { PageHeader } from "@/components/ui/PageHeader";
import { listMySpaces } from "@/lib/access";
import { shortDay } from "@/lib/calendar-dates";
import { dueTasks, pendingResponses, recentComments } from "@/lib/inbox-data";
import { relativeTime, todayInSeoul } from "@/lib/utils";

type Row = { key: string; href: string; title: string; meta: string; late?: boolean };

/** 알림: 내가 아직 해야 하는 것만 모은다. 처리하면 사라진다. */
export default async function InboxPage() {
  const [spaces, waiting, due, issues, comments] = await Promise.all([listMySpaces(), pendingResponses(), dueTasks(), assignedIssues(), recentComments()]);
  const names = new Map(spaces.map(({ space }) => [space.id, space.name]));
  const today = todayInSeoul();

  const sections: { title: string; rows: Row[] }[] = [
    {
      title: "응답이 필요해요",
      rows: waiting.map((m) => ({
        key: m.id,
        href: `/s/${m.spaceId}/m/${m.id}`,
        title: m.title,
        meta: m.status === "confirmed" && m.start
          ? `${names.get(m.spaceId) ?? ""} · ${shortDay(m.start)} 참석 여부`
          : `${names.get(m.spaceId) ?? ""} · ${shortDay(m.windowStart)}–${shortDay(m.windowEnd)} 가능한 날`,
      })),
    },
    {
      title: "지연 · 오늘 마감",
      rows: due.map((t) => ({
        key: t.id,
        href: `/s/${t.spaceId}/n/${t.noteId}`,
        title: t.body || "내용 없음",
        meta: `${t.noteTitle} · ${t.dueDate === today ? "오늘" : shortDay(t.dueDate!)}`,
        late: t.dueDate! < today,
      })),
    },
    {
      title: "담당 이슈",
      rows: issues.slice(0, 20).map(({ issue, spaceName }) => ({
        key: issue.id,
        href: `/s/${issue.spaceId}?tab=issues&issue=${issue.id}#issue-${issue.id}`,
        title: issue.title,
        meta: spaceName,
      })),
    },
    {
      title: "새 댓글 (7일)",
      rows: comments.map((c) => ({
        key: c.id,
        href: `/s/${c.spaceId}/n/${c.noteId}`,
        title: c.body,
        meta: `${c.author ?? "이름 없음"} · ${c.noteTitle} · ${relativeTime(c.createdAt)}`,
      })),
    },
  ];
  const filled = sections.filter((section) => section.rows.length > 0);

  return (
    <div className="workspace-page">
      <PageHeader title="알림" />
      {filled.length === 0 && <p className="rounded-lg border border-dashed border-line-2 px-4 py-10 text-center text-sm text-ink-2">지금 챙길 알림이 없어요.</p>}
      {filled.map((section) => (
        <section key={section.title} aria-label={section.title} className="flex flex-col gap-2">
          <h2 className="text-sm font-semibold text-ink">{section.title} <span className="font-normal text-ink-3">{section.rows.length}</span></h2>
          <ListBox>
            {section.rows.map((row) => (
              <ListRow key={row.key} href={row.href} title={<span className="line-clamp-1 break-all">{row.title}</span>}
                trailing={<span className={row.late ? "text-danger" : undefined}>{row.meta}</span>} />
            ))}
          </ListBox>
        </section>
      ))}
    </div>
  );
}
