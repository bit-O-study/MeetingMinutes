"use server";

import { and, asc, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { requireNoteAccess } from "@/lib/access";
import { db } from "@/lib/db";
import { noteComments, noteFavorites, users } from "@/lib/db/schema";

const uuid = z.string().uuid();
const commentBody = z.string().trim().min(1).max(2000);

export type NoteComment = { id: string; body: string; author: string; createdAt: string; mine: boolean };

/** 댓글 목록. 권한 확인은 requireNoteAccess 가 먼저 한다. */
export async function listNoteComments(noteId: unknown): Promise<NoteComment[]> {
  const id = uuid.parse(noteId);
  const { userId } = await requireNoteAccess(id);
  const rows = await db
    .select({ id: noteComments.id, body: noteComments.body, authorId: noteComments.authorId, name: users.name, createdAt: noteComments.createdAt })
    .from(noteComments)
    .leftJoin(users, eq(users.id, noteComments.authorId))
    .where(eq(noteComments.noteId, id))
    .orderBy(asc(noteComments.createdAt), asc(noteComments.id))
    .limit(500);
  return rows.map((row) => ({
    id: row.id,
    body: row.body,
    author: row.name ?? "이름 없음",
    createdAt: row.createdAt.toISOString(),
    mine: row.authorId === userId,
  }));
}

export async function addNoteComment(noteId: unknown, body: unknown): Promise<NoteComment[]> {
  const id = uuid.parse(noteId);
  const text = commentBody.parse(body);
  const { userId } = await requireNoteAccess(id);
  await db.insert(noteComments).values({ noteId: id, authorId: userId, body: text });
  return listNoteComments(id);
}

/** 내가 쓴 댓글만 지운다. 조건에 작성자를 넣어 남의 것은 아무 일도 일어나지 않는다. */
export async function deleteNoteComment(noteId: unknown, commentId: unknown): Promise<NoteComment[]> {
  const id = uuid.parse(noteId);
  const target = uuid.parse(commentId);
  const { userId } = await requireNoteAccess(id);
  await db.delete(noteComments).where(and(eq(noteComments.id, target), eq(noteComments.noteId, id), eq(noteComments.authorId, userId)));
  return listNoteComments(id);
}

/** 목표 상태를 받는다. 두 번 눌려도 결과가 같다. */
export async function setNoteFavorite(noteId: unknown, favorite: unknown): Promise<void> {
  const id = uuid.parse(noteId);
  const on = z.boolean().parse(favorite);
  const { userId } = await requireNoteAccess(id);
  if (on) await db.insert(noteFavorites).values({ userId, noteId: id }).onConflictDoNothing();
  else await db.delete(noteFavorites).where(and(eq(noteFavorites.userId, userId), eq(noteFavorites.noteId, id)));
  // 사이드바의 즐겨찾기 목록을 다시 읽는다.
  revalidatePath("/", "layout");
}
