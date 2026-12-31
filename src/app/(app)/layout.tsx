import { after } from "next/server";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { and, eq, isNull, sql } from "drizzle-orm";

import { BottomNav } from "@/components/shell/BottomNav";
import { Sidebar } from "@/components/shell/Sidebar";
import { TopBar } from "@/components/shell/TopBar";
import { CommandPalette } from "@/components/shell/CommandPalette";
import { listMySpaces } from "@/lib/access";
import { listFavoriteNotes } from "@/lib/favorites";
import { pendingResponses } from "@/lib/inbox-data";
import { auth } from "@/lib/auth";
import { loginReturnTo, PATH_HEADER } from "@/lib/login-input";
import { db } from "@/lib/db";
import { notes, spaceMembers, spaces, tasks } from "@/lib/db/schema";
import { recordVisit } from "@/lib/visits";
import { assignedIssues } from "@/components/screens/assigned-issues";
import { plannerSummary } from "@/lib/planner-data";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const session = await auth();
  if (!session?.user?.id) {
    // 받은 링크를 열었다가 로그인하면 그 화면으로 돌아가게 한다.
    const returnTo = loginReturnTo((await headers()).get(PATH_HEADER));
    redirect(returnTo === "/" ? "/login" : `/login?${new URLSearchParams({ returnTo })}`);
  }

  const user = {
    id: session.user.id,
    name: session.user.name,
    image: session.user.image,
  };

  // 하루 접속 기록(통합 어드민 통계) — 응답을 보낸 뒤에 써서 화면 여는 시간을 늘리지 않는다.
  after(() => recordVisit(user.id));

  const [spaceRows, [taskCount], myIssues, personal, favorites, waiting] = await Promise.all([
    listMySpaces(),
    db
      .select({ n: sql<number>`count(*)::int` })
      .from(tasks)
      .innerJoin(notes, and(eq(notes.id, tasks.noteId), eq(notes.spaceId, tasks.spaceId)))
      .innerJoin(spaces, eq(spaces.id, notes.spaceId))
      .innerJoin(spaceMembers, and(eq(spaceMembers.spaceId, spaces.id), eq(spaceMembers.userId, user.id)))
      .where(and(eq(tasks.assigneeId, user.id), isNull(tasks.doneAt), isNull(notes.deletedAt), isNull(spaces.deletedAt))),
    assignedIssues(),
    plannerSummary(),
    listFavoriteNotes(user.id),
    pendingResponses(),
  ]);

  return (
    <div className="app-shell">
      <a href="#main-content" className="skip-link">본문으로 이동</a>
      <CommandPalette projects={spaceRows.map((r) => ({ id: r.space.id, name: r.space.name }))} />
      <TopBar user={user} inboxCount={waiting.length} />
      <div className="app-body">
        <Sidebar inboxCount={waiting.length} favorites={favorites} user={user} spaces={spaceRows.map((r) => r.space)} openTaskCount={(taskCount?.n ?? 0) + myIssues.length + personal.open} />
        {/* 휴대폰에서는 아래 메뉴가 떠 있으므로 그만큼 아래를 비운다. */}
        <main id="main-content" tabIndex={-1} className="app-main">{children}</main>
      </div>
      <BottomNav
        user={user}
        openTaskCount={(taskCount?.n ?? 0) + myIssues.length + personal.open}
      />
    </div>
  );
}
