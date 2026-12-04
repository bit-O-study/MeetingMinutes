import "server-only";

import { and, eq, isNull, sql } from "drizzle-orm";

import type { SpaceAccess } from "@/lib/access";
import { shortDay } from "@/lib/calendar-dates";
import { db } from "@/lib/db";
import { meetings, noteDocs, notes } from "@/lib/db/schema";
import { TEMPLATES, buildTemplateDoc, defaultTemplateFor, docToPlainText } from "@/lib/templates";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** 약속의 회의록을 프로젝트 기본 양식으로 만들고 약속에 연결한다. 조율 확정과 바로 잡기가 같이 쓴다. */
export async function createMeetingNote(
  tx: Tx,
  meeting: { id: string; spaceId: string; title: string },
  access: SpaceAccess,
  start: string,
): Promise<string> {
  const template = defaultTemplateFor(access.space.kind);
  let sessionNo: number | null = null;
  if (TEMPLATES[template].usesSessionNo) {
    const [last] = await tx
      .select({ n: notes.sessionNo })
      .from(notes)
      .where(and(eq(notes.spaceId, meeting.spaceId), eq(notes.template, "study"), isNull(notes.deletedAt)))
      .orderBy(sql`${notes.sessionNo} desc nulls last`)
      .limit(1);
    sessionNo = (last?.n ?? 0) + 1;
  }
  const content = buildTemplateDoc(template, sessionNo ?? 1);
  const [note] = await tx
    .insert(notes)
    .values({
      spaceId: meeting.spaceId,
      title: `${meeting.title} · ${shortDay(start)}`,
      template,
      content,
      plainText: docToPlainText(content),
      sessionNo,
      createdBy: access.userId,
      updatedBy: access.userId,
    })
    .returning({ id: notes.id });
  await tx.insert(noteDocs).values({ noteId: note.id }).onConflictDoNothing();
  await tx.update(meetings).set({ noteId: note.id }).where(eq(meetings.id, meeting.id));
  return note.id;
}
