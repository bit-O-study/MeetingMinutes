import { ActiveTabInView } from "@/components/screens/ActiveTabInView";
import { MeetingsTab } from "@/components/meetings/MeetingsTab";
import { ProjectChat } from "@/components/screens/ProjectChat";
import { ChatOverview } from "@/components/screens/ChatOverview";
import { IssuePanel } from "@/components/screens/IssuePanel";
import { listProjectMessages } from "@/lib/actions/project-chat";
import { listIssues } from "@/lib/actions/issues";
import { ISSUE_STATUSES } from "@/lib/issue-labels";
/**
 * S-02 스페이스 · CODEX
 * 스페이스 권한을 먼저 확인하고 선택한 탭만 조회한다.
 */
import Link from "@/components/PendingLink";
import { and, asc, desc, eq, isNull } from "drizzle-orm";
import { Badge, NoteStatusBadge } from "@/components/ui/Badge";
import { Card, EmptyState } from "@/components/ui/Panels";
import { ListBox, ListRow } from "@/components/ui/ListRow";
import { ProjectIcon } from "@/components/ui/ProjectIcon";
import { PROJECT_SCOPE_CLASS, projectColor } from "@/components/ui/projectColor";
import { buttonClass } from "@/components/ui/Button";
import { Plus } from "lucide-react";
import styles from "@/components/screens/Project.module.css";
import { ProjectTasks } from "@/components/screens/ProjectTasks";
import { AvatarStack } from "@/components/ui/Avatar";
import { SpaceOwnerPanel } from "@/components/screens/SpaceOwnerPanel";
import { listSpaceMembers } from "@/lib/actions/spaces";
import { SpaceMembers } from "@/components/screens/SpaceMembers";
import { openQuestionCounts } from "@/lib/actions/search";
import { requireSpaceMember } from "@/lib/access";
import { db } from "@/lib/db";
import { notes, tasks, users } from "@/lib/db/schema";
import { sql } from "drizzle-orm";
import { cn, isOverdue, relativeTime, todayInSeoul } from "@/lib/utils";

export default async function SpacePage({ params, searchParams }: PageProps<"/s/[spaceId]">) {
  const { spaceId } = await params;
  const { space, role, userId } = await requireSpaceMember(spaceId);
  const query = await searchParams;
  const tab = query.tab === "notes" || query.tab === "chat" || query.tab === "tasks" || query.tab === "members" || query.tab === "issues" || query.tab === "meetings" ? query.tab : "chat";
  const today = todayInSeoul();
  const requestedPage = Number(query.page ?? 1);
  const notePage = Number.isSafeInteger(requestedPage) ? Math.max(1, Math.min(10000, requestedPage)) : 1;
  // 미검토 대화가 실제 작업을 밀어내지 않도록 기본 목록은 열린 이슈만 조회한다.
  const status = query.status === "raw" || query.status === "open" || query.status === "in_progress" || query.status === "closed" ? query.status : query.status === "all" || query.issue ? undefined : "open";
  const [members, questionCounts, noteRows, taskRows, issueList, chatList] = await Promise.all([
    listSpaceMembers(spaceId),
    tab === "notes" ? openQuestionCounts(spaceId, notePage) : {} as Record<string, number>,
    tab === "notes" ? db
    // 카드 미리보기용 본문 앞부분(재디자인) — 전체 본문을 읽지 않게 DB 에서 자른다.
    .select({ id: notes.id, title: notes.title, status: notes.status, updatedAt: notes.updatedAt, updatedByName: users.name, excerpt: sql<string>`left(${notes.plainText}, 140)` })
    .from(notes).leftJoin(users, eq(users.id, notes.updatedBy))
    .where(and(eq(notes.spaceId, spaceId), isNull(notes.deletedAt)))
    .orderBy(desc(notes.updatedAt), asc(notes.id)).limit(31).offset((notePage - 1) * 30) : [],
    tab === "tasks" ? db
    .select({ task: tasks, noteTitle: notes.title, assigneeName: users.name })
    .from(tasks)
    .innerJoin(notes, and(eq(notes.id, tasks.noteId), eq(notes.spaceId, tasks.spaceId)))
    .leftJoin(users, eq(users.id, tasks.assigneeId))
    .where(and(eq(notes.spaceId, spaceId), isNull(notes.deletedAt)))
    .orderBy(asc(tasks.dueDate), asc(tasks.createdAt), asc(tasks.id)) : [],
    tab === "issues" ? listIssues(spaceId, status, query.issue ? 1 : Number(query.page ?? 1), typeof query.issue === "string" ? query.issue : undefined) : null,
    tab === "chat" ? listProjectMessages(spaceId, Number(query.page ?? 1)) : null,
  ]);
  const kindLabels = { study: "스터디", handover: "인수인계", general: "일반" };
  const tabs = [{ value: "chat", label: "대화" }, { value: "notes", label: "노트" }, { value: "web", label: "기획" }, { value: "tasks", label: "할 일" }, { value: "meetings", label: "일정" }, { value: "issues", label: "이슈" }, { value: "members", label: role === "owner" ? "멤버·설정" : "멤버" }];
  const color = projectColor(spaceId);

  // 프로젝트의 식별 색은 아이콘에 남기고, 주요 동작과 탐색은 공통 스타일을 쓴다.
  return (
    <div className={cn("workspace-page project-page", PROJECT_SCOPE_CLASS[color], tab === "chat" && styles.chatPage)}>
      <header className={`project-heading ${styles.heading}`}>
        <div className={styles.identity}>
          <ProjectIcon spaceId={spaceId} name={space.name} />
          <div className="min-w-0 flex-1">
            <h1 className="break-words text-lg font-semibold tracking-tight">{space.name}</h1>
            <p>{kindLabels[space.kind]} · 멤버 {members.length}명</p>
          </div>
          <div className="hidden sm:block"><AvatarStack people={members} /></div>
        </div>
        <div className={styles.actions}>
          <Link href={"/s/" + spaceId + "/new"} className={buttonClass("primary", "sm")}>
            <Plus className="size-4" />새 노트
          </Link>
        </div>
      </header>

      <nav aria-label="프로젝트 메뉴" className="section-tabs">
        {/* 「기획」만 별도 경로(/web)다. 캔버스가 화면 전체 높이를 써야 해서 탭 안에 넣지 않았다.
            작은 화면에서는 탭 줄이 가로로 넘쳐 뒤쪽 탭이 안 보이므로 「기획」을 앞쪽(세 번째)에 둔다. */}
        {tabs.map((item) => (
          <Link key={item.value} href={item.value === "web" ? "/s/" + spaceId + "/web" : "/s/" + spaceId + "?tab=" + item.value}
            aria-current={tab === item.value ? "page" : undefined}
            className={cn("relative px-3 py-2.5 text-[13px] font-medium whitespace-nowrap focus-visible:outline-2 focus-visible:outline-accent",
              tab === item.value ? "text-ink after:absolute after:inset-x-2 after:-bottom-px after:h-0.5 after:rounded-full after:bg-accent" : "text-ink-3 hover:text-ink-2")}>{item.label}</Link>
        ))}
        <ActiveTabInView key={tab} />
      </nav>

      {tab === "meetings" && <MeetingsTab spaceId={spaceId} query={query} />}
      {tab === "chat" && chatList && <div className="project-conversation"><ProjectChat spaceId={spaceId} userId={userId} members={members} rows={chatList.rows} total={chatList.total} page={chatList.page} /><ChatOverview spaceId={spaceId} /></div>}

      {tab === "notes" && (
        noteRows.length === 0 ? (
          <Card><EmptyState title="첫 노트를 만들어 보세요" hint="스터디 회의록, 인수인계 메모, 빈 노트로 시작할 수 있어요." action={{ href: "/s/" + spaceId + "/new", label: "새 노트" }} /></Card>
        ) : (
          <ListBox>
            {noteRows.slice(0, 30).map((note) => (
              <ListRow
                key={note.id}
                href={"/s/" + spaceId + "/n/" + note.id}
                title={note.title}
                sub={note.excerpt?.trim() ? <span className="line-clamp-1 break-all">{note.excerpt}</span> : undefined}
                trailing={<>
                  {questionCounts[note.id] > 0 && <Badge tone="warn">질문 {questionCounts[note.id]}</Badge>}
                  <span>{note.updatedByName ?? "이름 없음"} · {relativeTime(note.updatedAt)}</span>
                  <NoteStatusBadge status={note.status} />
                </>}
              />
            ))}
          </ListBox>
        )
      )}

      {tab === "notes" && <nav aria-label="노트 페이지" className="flex gap-3">{notePage > 1 && <Link href={`/s/${spaceId}?tab=notes&page=${notePage - 1}`} className={buttonClass("ghost", "sm")}>이전</Link>}{noteRows.length > 30 && <Link href={`/s/${spaceId}?tab=notes&page=${notePage + 1}`} className={buttonClass("ghost", "sm")}>다음</Link>}</nav>}

      {tab === "tasks" && (
        <ProjectTasks spaceId={spaceId} userId={userId} today={today} members={members} query={query}
          rows={taskRows.map(({ task, noteTitle, assigneeName }) => ({
            id: task.id, body: task.body, noteId: task.noteId, spaceId, noteTitle,
            assigneeId: task.assigneeId, spaceName: task.assigneeId ? assigneeName ?? "이름 없음" : "공용",
            dueDate: task.dueDate, done: Boolean(task.doneAt), overdue: isOverdue(task.dueDate, task.doneAt),
          }))} />
      )}

      {tab === "issues" && issueList && <>
        <header className={styles.issueHeading}>
          <h2>{status === "raw" ? "검토함" : "프로젝트 이슈"}</h2>
          <p>{status === "raw" ? "대화에서 담은 후보를 검토하세요. 후보를 삭제해도 원문은 남습니다." : "실행할 작업을 관리합니다. 대화에서 담은 후보는 검토함에 있습니다."}</p>
        </header>
        <div className="flex flex-wrap items-center gap-2">
          <nav aria-label="이슈 상태" className="flex flex-wrap gap-1.5">
            {Object.entries(ISSUE_STATUSES).sort(([a], [b]) => Number(a === "raw") - Number(b === "raw")).map(([value, label]) => (
              <Link key={value} aria-current={status === value ? "page" : undefined} href={"/s/" + spaceId + "?tab=issues&status=" + value}
                className={cn("inline-flex min-h-10 items-center rounded-lg px-3.5 text-[13px] font-medium", status === value ? "bg-accent-soft text-accent" : "bg-surface text-ink-2")}>{value === "raw" ? "검토함" : label}</Link>
            ))}
            <Link href={"/s/" + spaceId + "?tab=issues&status=all"} aria-current={!status ? "page" : undefined}
              className={cn("inline-flex min-h-10 items-center rounded-lg px-3.5 text-[13px] font-medium", !status ? "bg-accent-soft text-accent" : "bg-surface text-ink-2")}>전체</Link>
          </nav>
          <span className="ml-auto text-sm text-ink-3">{issueList.total}개</span>
        </div>
        <IssuePanel key={`${status ?? "all"}:${issueList.page}:${query.issue ?? ""}`} spaceId={spaceId} members={members} rows={issueList.rows} />
        <nav aria-label="이슈 페이지" className="flex gap-2">
          {issueList.page > 1 && <Link className={buttonClass("ghost", "sm")} href={"/s/" + spaceId + "?tab=issues&status=" + (status ?? "all") + "&page=" + (issueList.page - 1)}>이전</Link>}
          {issueList.page * 30 < issueList.total && <Link className={buttonClass("ghost", "sm")} href={"/s/" + spaceId + "?tab=issues&status=" + (status ?? "all") + "&page=" + (issueList.page + 1)}>다음</Link>}
        </nav>
      </>}

      {tab === "members" && (
        <>
          <SpaceMembers spaceId={spaceId} role={role} userId={userId} members={members} />
          {role === "owner" && <SpaceOwnerPanel key={space.name} spaceId={spaceId} name={space.name} />}
        </>
      )}
    </div>
  );
}
