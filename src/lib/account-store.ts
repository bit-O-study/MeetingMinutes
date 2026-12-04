import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/lib/db";
import { accounts, dailyVisits, inviteLinks, issues, meetingResponses, noteFavorites, passwordCredentials, personalPlannerItems, personalTimetable, pollParticipants, polls, projectFolderAssignments, projectFolders, sessions, shareLinks, spaceMembers, spaces, tasks, users, verificationTokens } from "@/lib/db/schema";

/** 인증된 본인과 검증한 비밀번호 해시만 액션에서 전달한다. 공동 기록의 FK는 익명 사용자로 남긴다. */
export async function deactivateAccount(userId: string, verifiedHash: string): Promise<"done" | "owner" | "changed"> {
  return db.transaction(async tx => {
    const [user] = await tx.select().from(users).where(eq(users.id, userId)).for("update");
    if (!user || user.deactivatedAt) return "changed";
    const [credential] = await tx.select().from(passwordCredentials).where(eq(passwordCredentials.userId, userId)).for("update");
    if (!credential || credential.passwordHash !== verifiedHash) return "changed";
    // 사용자 행 잠금은 프로젝트 생성·소유권 이전과 공유한다. 검사 뒤 새 소유권이 생기는 경합을 막는다.
    const owned = await tx.select({ id: spaces.id }).from(spaces).where(and(eq(spaces.ownerId, userId), isNull(spaces.deletedAt))).limit(1);
    if (owned.length) return "owner";
    await tx.update(users).set({ name: "탈퇴한 사용자", email: `withdrawn-${userId}@invalid.local`, image: null, bio: "", profileTone: "lavender", deactivatedAt: new Date(), profileVersion: user.profileVersion + 1 }).where(eq(users.id, userId));
    await tx.delete(sessions).where(eq(sessions.userId, userId));
    await tx.delete(accounts).where(eq(accounts.userId, userId));
    await tx.delete(passwordCredentials).where(eq(passwordCredentials.userId, userId));
    await tx.delete(verificationTokens).where(eq(verificationTokens.identifier, user.email));
    await tx.delete(inviteLinks).where(eq(inviteLinks.createdBy, userId));
    await tx.delete(shareLinks).where(eq(shareLinks.createdBy, userId));
    await tx.delete(spaceMembers).where(eq(spaceMembers.userId, userId));
    await tx.delete(personalPlannerItems).where(eq(personalPlannerItems.ownerId, userId));
    await tx.delete(personalTimetable).where(eq(personalTimetable.ownerId, userId));
    await tx.delete(projectFolderAssignments).where(eq(projectFolderAssignments.ownerId, userId));
    await tx.delete(projectFolders).where(eq(projectFolders.ownerId, userId));
    await tx.delete(noteFavorites).where(eq(noteFavorites.userId, userId));
    await tx.delete(dailyVisits).where(eq(dailyVisits.userId, userId));
    await tx.delete(meetingResponses).where(eq(meetingResponses.userId, userId));
    await tx.delete(polls).where(eq(polls.ownerId, userId));
    await tx.update(pollParticipants).set({ userId: null, displayName: "탈퇴한 사용자", nameKey: `withdrawn-${userId}` }).where(eq(pollParticipants.userId, userId));
    await tx.update(tasks).set({ assigneeId: null }).where(eq(tasks.assigneeId, userId));
    await tx.update(issues).set({ assigneeId: null }).where(eq(issues.assigneeId, userId));
    return "done";
  });
}
