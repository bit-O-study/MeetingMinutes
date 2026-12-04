import { ButtonLink } from "@/components/ui/Button";
import { isIsoDay, monthOf } from "@/lib/calendar-dates";
import { loadGroupMonth } from "@/lib/group-calendar-data";
import { listSpaceMeetings } from "@/lib/meeting-data";
import { todayInSeoul } from "@/lib/utils";

import { GroupCalendar } from "./GroupCalendar";
import { MeetingList } from "./MeetingList";

/** 스페이스 화면의 "일정" 탭. 스스로 데이터를 읽어서 스페이스 화면의 조회 묶음을 건드리지 않는다. */
export async function MeetingsTab({ spaceId, query }: { spaceId: string; query: Record<string, string | string[] | undefined> }) {
  const today = todayInSeoul();
  const start = typeof query.start === "string" && isIsoDay(query.start) ? query.start : undefined;
  const month = typeof query.month === "string" && /^(20\d{2}|2100)-(0[1-9]|1[0-2])$/.test(query.month) ? query.month : monthOf(start ?? today);
  const [group, meetings] = await Promise.all([loadGroupMonth(spaceId, month), listSpaceMeetings(spaceId)]);
  return (
    <div className="flex flex-col gap-4">
      <GroupCalendar key={`${month}:${start ?? ""}:${query.new ?? ""}`} spaceId={spaceId} month={month} today={today}
        events={group.events} dues={group.dues} members={group.members} openNew={query.new === "1"} startDay={start}
        initialTitle={typeof query.title === "string" ? query.title.slice(0, 120) : undefined}
        initialLocation={typeof query.location === "string" ? query.location.slice(0, 200) : undefined} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-sm font-semibold">전체 약속과 조율</h2>
        {/* 멤버가 아닌 사람에게도 링크로 받는 투표. 스페이스와 무관한 개인 투표라 그룹 약속과 따로 만든다. */}
        <ButtonLink href="/polls/new" variant="ghost" size="sm">링크 투표</ButtonLink>
      </div>
      <MeetingList meetings={meetings} spaceId={spaceId} today={today} />
    </div>
  );
}
