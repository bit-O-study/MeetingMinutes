"use client";

import { Search } from "lucide-react";
import { useState } from "react";
import { eachDay, addMonths } from "@/lib/calendar-dates";
import { occursOnDay, type CalendarEntry } from "@/lib/calendar-entries";
import { DayPanel } from "./DayPanel";

type Props = Omit<React.ComponentProps<typeof DayPanel>, "day"> & { month: string };

/** 격자 안에서 잘리는 긴 제목도 목록에서 읽고 찾을 수 있다. 권한을 거친 현재 달 데이터만 검색한다. */
export function AgendaView({ month, entries, ...props }: Props) {
  const [query, setQuery] = useState("");
  const term = query.trim().toLocaleLowerCase("ko");
  const matching = entries.filter((entry: CalendarEntry) => !term || [entry.title, entry.linkTitle, entry.note, props.layerLabel(entry.layerId)].some(text => text?.toLocaleLowerCase("ko").includes(term)));
  const days = eachDay(`${month}-01`, `${addMonths(month, 1)}-01`).filter(day => day.startsWith(month) && matching.some(entry => occursOnDay(entry, day)));
  return <section aria-label="월간 일정 목록" className="flex flex-col gap-6 rounded-2xl border border-line bg-surface p-4 sm:p-6">
    <label className="flex min-h-11 items-center gap-3 rounded-xl border border-line bg-ground px-3"><Search className="size-4 shrink-0 text-ink-3" /><span className="sr-only">이 달의 일정 찾기</span><input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="이 달의 일정 찾기" className="min-w-0 flex-1 bg-transparent py-3 text-base outline-none" /></label>
    <p role="status" className="text-sm text-ink-2">{term ? `“${query.trim()}” 검색 결과` : `${Number(month.slice(5))}월 일정`} · {days.length}일</p>
    {days.map(day => <DayPanel key={day} {...props} entries={matching} day={day} />)}
    {!days.length && <div className="py-4 text-center text-sm text-ink-2"><p>{term ? "일치하는 일정이 없습니다. 다른 검색어로 찾아보세요." : "이 달에 표시할 일정이 없습니다."}</p>{!term && props.onCreate && <button type="button" onClick={() => props.onCreate?.("event", props.today.startsWith(month) ? props.today : `${month}-01`)} className="mt-4 min-h-11 rounded-lg bg-accent px-4 font-medium text-on-accent">일정 추가</button>}</div>}
  </section>;
}
