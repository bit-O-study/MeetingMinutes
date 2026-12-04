import "server-only";

import { and, asc, eq, gte, inArray, lte } from "drizzle-orm";

import { mySpaceIds } from "@/lib/access";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { meetingResponses, meetings } from "@/lib/db/schema";

/** 오늘 걸쳐 있는, 내가 속한 프로젝트의 확정 약속. 범위를 먼저 좁힌 뒤 조회한다. */
export async function todaysAppointments(today: string) {
  const [user, spaceIds] = await Promise.all([requireUser(), mySpaceIds()]);
  if (spaceIds.length === 0) return [];
  const rows = await db
    .select({ id: meetings.id, spaceId: meetings.spaceId, title: meetings.title, start: meetings.confirmedStart, from: meetings.confirmedFrom, to: meetings.confirmedTo })
    .from(meetings)
    .where(and(inArray(meetings.spaceId, spaceIds), eq(meetings.status, "confirmed"), lte(meetings.confirmedStart, today), gte(meetings.confirmedEnd, today)))
    .orderBy(asc(meetings.confirmedFrom), asc(meetings.createdAt))
    .limit(20);
  if (rows.length === 0) return [];
  const mine = await db
    .select({ meetingId: meetingResponses.meetingId, day: meetingResponses.day })
    .from(meetingResponses)
    .where(and(inArray(meetingResponses.meetingId, rows.map((r) => r.id)), eq(meetingResponses.userId, user.id)));
  return rows.map((row) => ({ ...row, needsMyAnswer: !mine.some((m) => m.meetingId === row.id && m.day === row.start) }));
}
