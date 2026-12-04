import "server-only";
import { and, eq, isNull } from "drizzle-orm";
import { requireUser, UnauthenticatedError } from "@/lib/auth";
import { db } from "@/lib/db";
import { spaces, users } from "@/lib/db/schema";
import type { Profile } from "@/lib/profile-input";

export async function myProfile(): Promise<Profile> {
  const user = await requireUser();
  const [row] = await db.select().from(users).where(and(eq(users.id, user.id), isNull(users.deactivatedAt)));
  if (!row) throw new UnauthenticatedError();
  return { name: row.name ?? "", bio: row.bio, tone: row.profileTone, image: row.image, version: row.profileVersion, email: row.email };
}

export async function myOwnedSpaces() {
  const user = await requireUser();
  return db.select({ id: spaces.id, name: spaces.name }).from(spaces).where(and(eq(spaces.ownerId, user.id), isNull(spaces.deletedAt)));
}
