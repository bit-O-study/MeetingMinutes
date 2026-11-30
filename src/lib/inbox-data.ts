import "server-only";

import { cache } from "react";
import { and, asc, desc, eq, gte, inArray, isNull, lte, ne, or, sql } from "drizzle-orm";

import { mySpaceIds } from "@/lib/access";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { meetingResponses, meetings, noteComments, notes, tasks, users } from "@/lib/db/schema";
import { todayInSeoul } from "@/lib/utils";

/**
 * 알림은 따로 저장하지 않는다. 지금 데이터에서 "내가 아직 해야 하는 것"을 계산한다 —
 * 처리하면 저절로 사라지므로 읽음 표시와 어긋날 것이 없다.
 * 모든 조회는 내가 속한 프로젝트로 범위를 먼저 좁힌다.
 */

/** 아직 답하지 않은 약속(참석)과 조율(가능한 날). 사이드바 숫자에도 쓴다. */
export const pendingResponses = cache(async () => {
  const [user, spaceIds] = await Promise.all([requireUser(), mySpaceIds()]);
  if (spaceIds.length === 0) return [];
  const today = todayInSeoul();
  const rows = await db
    .select({ id: meetings.id, spaceId: meetings.spaceId, title: meetings.title, status: meetings.status, start: meetings.confirmedStart, windowStart: meetings.windowStart, windowEnd: meetings.windowEnd })
    .from(meetings)
    .where(
      and(
        inArray(meetings.spaceId, spaceIds),
        or(
          and(eq(meetings.status, "confirmed"), gte(meetings.confirmedEnd, today)),
          and(eq(meetings.status, "polling"), gte(meetings.windowEnd, today)),
        ),
        // 약속은 시작일의 응답이 참석 여부이고, 조율은 어느 날이든 답했으면 응답한 것이다.
        sql`not exists (select 1 from ${meetingResponses} r where r.meeting_id = ${meetings.id} and r.user_id = ${user.id}
          and (${meetings.status} = 'polling' or r.day = ${meetings.confirmedStart}))`,
      ),
    )
    .orderBy(asc(meetings.confirmedStart), asc(meetings.windowStart), asc(meetings.id))
    .limit(30);
  return rows;
});

export async function dueTasks() {
  const [user, spaceIds] = await Promise.all([requireUser(), mySpaceIds()]);
  if (spaceIds.length === 0) return [];
  return db
    .select({ id: tasks.id, body: tasks.body, dueDate: tasks.dueDate, noteId: tasks.noteId, spaceId: tasks.spaceId, noteTitle: notes.title })
    .from(tasks)
    .innerJoin(notes, and(eq(notes.id, tasks.noteId), eq(notes.spaceId, tasks.spaceId)))
    .where(and(inArray(tasks.spaceId, spaceIds), isNull(notes.deletedAt), eq(tasks.assigneeId, user.id), isNull(tasks.doneAt), lte(tasks.dueDate, todayInSeoul())))
    .orderBy(asc(tasks.dueDate), asc(tasks.id))
    .limit(30);
}

/** 내가 만들었거나 댓글을 단 노트에 남이 최근 7일 안에 단 댓글. */
export async function recentComments() {
  const [user, spaceIds] = await Promise.all([requireUser(), mySpaceIds()]);
  if (spaceIds.length === 0) return [];
  const since = new Date(Date.now() - 7 * 86400000);
  return db
    .select({ id: noteComments.id, body: noteComments.body, createdAt: noteComments.createdAt, author: users.name, noteId: notes.id, spaceId: notes.spaceId, noteTitle: notes.title })
    .from(noteComments)
    .innerJoin(notes, eq(notes.id, noteComments.noteId))
    .leftJoin(users, eq(users.id, noteComments.authorId))
    .where(
      and(
        inArray(notes.spaceId, spaceIds),
        isNull(notes.deletedAt),
        gte(noteComments.createdAt, since),
        ne(noteComments.authorId, user.id),
        or(
          eq(notes.createdBy, user.id),
          sql`exists (select 1 from ${noteComments} mine where mine.note_id = ${notes.id} and mine.author_id = ${user.id})`,
        ),
      ),
    )
    .orderBy(desc(noteComments.createdAt))
    .limit(20);
}
