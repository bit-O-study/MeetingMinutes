import "server-only";

import { and, asc, eq, gte, inArray, isNull, lte, or } from "drizzle-orm";

import { requireSpaceMember } from "@/lib/access";
import { db } from "@/lib/db";
import { meetingResponses, meetings, notes, spaceMembers, tasks } from "@/lib/db/schema";
import { monthWindow } from "@/lib/planner";

export type Attendance = "yes" | "maybe" | "no";

export type GroupEvent = {
  id: string;
  kind: "appointment" | "polling";
  title: string;
  location: string;
  start: string;
  end: string;
  from: string | null;
  to: string | null;
  /** 약속: 내 참석 여부. 조율: 항상 null */
  mine: Attendance | null;
  yes: number;
  maybe: number;
  needsMyAnswer: boolean;
};

export type GroupDue = { id: string; title: string; day: string; noteId: string };

/**
 * 한 프로젝트의 한 달. 멤버 확인을 조회보다 먼저 한다.
 * 개인 일정은 읽지 않는다 — 그룹 캘린더는 멤버 전원이 보는 화면이다.
 */
export async function loadGroupMonth(spaceId: string, month: string): Promise<{ events: GroupEvent[]; dues: GroupDue[]; members: number }> {
  const { userId } = await requireSpaceMember(spaceId);
  const range = monthWindow(month);
  const [rows, dueRows, memberRows] = await Promise.all([
    db
      .select()
      .from(meetings)
      .where(
        and(
          eq(meetings.spaceId, spaceId),
          or(
            and(eq(meetings.status, "confirmed"), lte(meetings.confirmedStart, range.to), gte(meetings.confirmedEnd, range.from)),
            and(eq(meetings.status, "polling"), lte(meetings.windowStart, range.to), gte(meetings.windowEnd, range.from)),
          ),
        ),
      )
      .orderBy(asc(meetings.confirmedStart), asc(meetings.confirmedFrom), asc(meetings.createdAt))
      .limit(200),
    db
      .select({ id: tasks.id, title: tasks.body, day: tasks.dueDate, noteId: tasks.noteId })
      .from(tasks)
      .innerJoin(notes, and(eq(notes.id, tasks.noteId), eq(notes.spaceId, tasks.spaceId)))
      .where(and(eq(tasks.spaceId, spaceId), isNull(notes.deletedAt), isNull(tasks.doneAt), gte(tasks.dueDate, range.from), lte(tasks.dueDate, range.to)))
      .orderBy(asc(tasks.dueDate), asc(tasks.createdAt))
      .limit(300),
    db.select({ userId: spaceMembers.userId }).from(spaceMembers).where(eq(spaceMembers.spaceId, spaceId)),
  ]);
  const memberIds = new Set(memberRows.map((m) => m.userId));
  const responses = rows.length
    ? await db
        .select({ meetingId: meetingResponses.meetingId, day: meetingResponses.day, userId: meetingResponses.userId, answer: meetingResponses.answer })
        .from(meetingResponses)
        .where(inArray(meetingResponses.meetingId, rows.map((r) => r.id)))
    : [];

  const events = rows.map((row): GroupEvent => {
    const confirmed = row.status === "confirmed";
    // 떠난 멤버의 답은 세지 않는다. 약속의 참석은 시작일의 응답 행이다.
    const own = responses.filter((r) => r.meetingId === row.id && memberIds.has(r.userId));
    const attendance = confirmed ? own.filter((r) => r.day === row.confirmedStart) : [];
    const mine = attendance.find((r) => r.userId === userId)?.answer ?? null;
    const start = confirmed ? row.confirmedStart! : row.windowStart;
    const end = confirmed ? row.confirmedEnd! : row.windowEnd;
    return {
      id: row.id,
      kind: confirmed ? "appointment" : "polling",
      title: row.title,
      location: row.location,
      start,
      end,
      from: confirmed ? row.confirmedFrom : null,
      to: confirmed ? row.confirmedTo : null,
      mine,
      yes: attendance.filter((r) => r.answer === "yes").length,
      maybe: attendance.filter((r) => r.answer === "maybe").length,
      needsMyAnswer: confirmed ? mine === null : !own.some((r) => r.userId === userId),
    };
  });

  return {
    events,
    dues: dueRows.map((d) => ({ id: d.id, title: d.title, day: d.day!, noteId: d.noteId })),
    members: memberRows.length,
  };
}
