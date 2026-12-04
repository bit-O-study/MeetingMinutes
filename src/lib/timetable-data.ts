import "server-only";
import { asc, eq } from "drizzle-orm";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { personalTimetable } from "@/lib/db/schema";
import type { TimetableSlot } from "@/lib/timetable";

export async function myTimetable(): Promise<TimetableSlot[]> {
  const user = await requireUser();
  return db.select({ id: personalTimetable.id, version: personalTimetable.version, title: personalTimetable.title, weekday: personalTimetable.weekday, from: personalTimetable.from, to: personalTimetable.to, startDate: personalTimetable.startDate, endDate: personalTimetable.endDate, memo: personalTimetable.memo })
    .from(personalTimetable).where(eq(personalTimetable.ownerId, user.id)).orderBy(asc(personalTimetable.weekday), asc(personalTimetable.from));
}
