import "server-only";

import { and, desc, eq, isNull } from "drizzle-orm";

import { db } from "@/lib/db";
import { noteFavorites, notes, spaceMembers, spaces } from "@/lib/db/schema";

/**
 * 내 즐겨찾기 노트. 멤버십 조인을 조회에 포함해, 프로젝트에서 빠진 뒤에는 제목도 나오지 않는다.
 * userId 는 세션에서 읽은 값만 넘긴다.
 */
export async function listFavoriteNotes(userId: string) {
  return db
    .select({ id: notes.id, title: notes.title, spaceId: notes.spaceId })
    .from(noteFavorites)
    .innerJoin(notes, eq(notes.id, noteFavorites.noteId))
    .innerJoin(spaces, eq(spaces.id, notes.spaceId))
    .innerJoin(spaceMembers, and(eq(spaceMembers.spaceId, spaces.id), eq(spaceMembers.userId, userId)))
    .where(and(eq(noteFavorites.userId, userId), isNull(notes.deletedAt), isNull(spaces.deletedAt)))
    .orderBy(desc(noteFavorites.createdAt))
    .limit(8);
}

export async function isFavoriteNote(userId: string, noteId: string): Promise<boolean> {
  const [row] = await db
    .select({ noteId: noteFavorites.noteId })
    .from(noteFavorites)
    .where(and(eq(noteFavorites.userId, userId), eq(noteFavorites.noteId, noteId)))
    .limit(1);
  return Boolean(row);
}
