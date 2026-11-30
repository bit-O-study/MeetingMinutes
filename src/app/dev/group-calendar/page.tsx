import { notFound } from "next/navigation";

import { GroupCalendar } from "@/components/meetings/GroupCalendar";

/** DB·로그인 없이 그룹 캘린더를 확인하는 고정 데이터 미리보기. 운영에서는 404. */
export default async function GroupCalendarPreview({ searchParams }: { searchParams: Promise<{ new?: string }> }) {
  if (process.env.NODE_ENV === "production") notFound();
  const query = await searchParams;
  const base = { location: "", mine: null, yes: 0, maybe: 0, needsMyAnswer: false, from: null, to: null };
  return (
    <div className="workspace-page">
      <GroupCalendar
        preview
        spaceId="00000000-0000-4000-8000-000000000001"
        month="2026-12"
        today="2026-12-01"
        startDay="2026-12-10"
        openNew={query.new === "1"}
        members={5}
        events={[
          { ...base, id: "a", kind: "appointment", title: "3주차 스터디", start: "2026-12-03", end: "2026-12-03", from: "19:00", to: "21:00", mine: "yes", yes: 4 },
          { ...base, id: "b", kind: "appointment", title: "4주차 스터디 · 긴 이름이 들어간 약속", start: "2026-12-10", end: "2026-12-10", from: "19:00", to: "21:00", location: "회의실 B", yes: 3, maybe: 1, needsMyAnswer: true },
          { ...base, id: "c", kind: "polling", title: "12월 회식", start: "2026-12-11", end: "2026-12-18", needsMyAnswer: true },
        ]}
        dues={[{ id: "t1", title: "API 명세 초안 공유", day: "2026-12-02", noteId: "n" }, { id: "t2", title: "배포 체크리스트", day: "2026-12-10", noteId: "n" }]}
      />
    </div>
  );
}
