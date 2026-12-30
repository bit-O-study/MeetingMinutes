"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";

import Link from "@/components/PendingLink";
import { buttonClass } from "@/components/ui/Button";
import { eachDay, monthOf, shortDay, stepMonth } from "@/lib/calendar-dates";
import type { GroupDue, GroupEvent } from "@/lib/group-calendar-data";
import { monthWindow } from "@/lib/planner";
import { cn } from "@/lib/utils";

import { AppointmentDialog } from "./AppointmentDialog";
import styles from "./GroupCalendar.module.css";

type Props = {
  spaceId: string;
  month: string;
  today: string;
  events: GroupEvent[];
  dues: GroupDue[];
  members: number;
  /** 주소의 ?new=1 — 통합 캘린더에서 날짜를 고르고 넘어온 경우 */
  openNew?: boolean;
  startDay?: string;
  /** 투표에서 넘어온 경우 처음 연 창에만 채우는 값 */
  initialTitle?: string;
  initialLocation?: string;
  preview?: boolean;
};

const FILTERS = [["appointment", "약속"], ["polling", "조율 중"], ["due", "할 일 마감"]] as const;
const ANSWER = { yes: "참석", maybe: "미정", no: "불참" } as const;
const timeText = (e: GroupEvent) => (e.from && e.to ? `${e.from}–${e.to}` : "종일");

/** 프로젝트 멤버가 함께 보는 월 캘린더. 약속은 채운 막대, 조율은 점선, 마감은 주황으로 모양까지 다르게 둔다. */
export function GroupCalendar({ spaceId, month, today, events, dues, members, openNew = false, startDay, initialTitle, initialLocation, preview = false }: Props) {
  const inMonth = (day: string) => monthOf(day) === month;
  const [selected, setSelected] = useState(startDay && inMonth(startDay) ? startDay : inMonth(today) ? today : `${month}-01`);
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [creating, setCreating] = useState<null | { mode: "direct" | "poll"; day: string; title?: string; location?: string }>(
    openNew ? { mode: "direct", day: startDay ?? today, title: initialTitle, location: initialLocation } : null,
  );

  const router = useRouter();
  function closeDialog() {
    setCreating(null);
    // ?new=1을 남겨 두면 저장한 뒤 새로고침할 때마다 빈 약속 창이 다시 뜬다.
    if (openNew && !preview) router.replace(`${href(month)}${startDay ? `&start=${startDay}` : ""}`, { scroll: false });
  }

  const range = monthWindow(month);
  const days = eachDay(range.from, range.to);
  const shown = events.filter((e) => !hidden.has(e.kind));
  const shownDues = hidden.has("due") ? [] : dues;
  const on = (day: string) => shown.filter((e) => e.start <= day && day <= e.end);
  const dayEvents = on(selected);
  const dayDues = shownDues.filter((d) => d.day === selected);
  const waiting = events.filter((e) => e.needsMyAnswer && e.end >= today);
  const href = (m: string) => `/s/${spaceId}?tab=meetings&month=${m}`;
  const canCreate = selected >= today;

  function toggle(key: string) {
    setHidden((prev) => {
      const next = new Set(prev);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  }

  return (
    <section aria-label="그룹 캘린더" className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Link href={href(stepMonth(month, -1))} scroll={false} aria-label="이전 달" className={styles.nav}><ChevronLeft className="size-4" /></Link>
        <h2 className="text-base font-semibold tabular-nums">{month.slice(0, 4)}년 {Number(month.slice(5))}월</h2>
        <Link href={href(stepMonth(month, 1))} scroll={false} aria-label="다음 달" className={styles.nav}><ChevronRight className="size-4" /></Link>
        {month !== monthOf(today) && <Link href={href(monthOf(today))} scroll={false} className={buttonClass("ghost", "sm")}>오늘</Link>}
        <div className="ml-auto flex flex-wrap items-center gap-1.5">
          {FILTERS.map(([key, label]) => (
            <button key={key} type="button" aria-pressed={!hidden.has(key)} onClick={() => toggle(key)} className={styles.filter}>{label}</button>
          ))}
          <button type="button" onClick={() => setCreating({ mode: "direct", day: canCreate ? selected : today })} className={buttonClass("primary", "sm")}>
            <Plus className="size-4" />그룹 약속
          </button>
        </div>
      </div>

      <div className={styles.layout}>
        <div className={styles.grid}>
          {["일", "월", "화", "수", "목", "금", "토"].map((w) => <span key={w} aria-hidden="true" className={styles.weekday}>{w}</span>)}
          {days.map((day) => {
            const list = on(day);
            const due = shownDues.filter((d) => d.day === day).length;
            const extra = list.length - 2;
            return (
              <button key={day} type="button" onClick={() => setSelected(day)}
                aria-pressed={day === selected}
                aria-label={`${shortDay(day)} 약속·조율 ${list.length}건${due ? `, 할 일 마감 ${due}건` : ""}`}
                className={cn(styles.cell, !inMonth(day) && styles.outside, day === selected && styles.selected)}>
                <span className={cn(styles.date, day === today && styles.today)}>{Number(day.slice(8))}</span>
                {list.slice(0, 2).map((e) => (
                  <span key={e.id} className={cn(styles.chip, e.kind === "appointment" ? styles.appointment : styles.polling)}>
                    {e.from ? `${e.from} ` : ""}{e.title}
                  </span>
                ))}
                {due > 0 && <span className={cn(styles.chip, styles.due)}>마감 {due}</span>}
                {extra > 0 && <span className={styles.more}>+{extra}</span>}
              </button>
            );
          })}
        </div>

        <div className="flex min-w-0 flex-col gap-3">
          <div className={styles.panel} aria-live="polite">
            <h3 className="text-xs font-semibold text-ink-3">{shortDay(selected)}</h3>
            {dayEvents.map((e) => (
              <Link key={e.id} href={`/s/${spaceId}/m/${e.id}`} className={styles.item}>
                <strong>{e.title}</strong>
                <span>
                  {e.kind === "appointment"
                    ? `${timeText(e)}${e.location ? ` · ${e.location}` : ""} · 참석 ${e.yes}/${members}${e.maybe ? ` · 미정 ${e.maybe}` : ""}`
                    : `조율 중 · ${shortDay(e.start)}–${shortDay(e.end)}`}
                </span>
                {e.kind === "appointment" && <em>{e.mine ? `내 응답: ${ANSWER[e.mine]}` : "응답 필요"}</em>}
              </Link>
            ))}
            {dayDues.map((d) => (
              <Link key={d.id} href={`/s/${spaceId}/n/${d.noteId}`} className={styles.item}>
                <strong>{d.title || "내용 없음"}</strong><span>할 일 마감</span>
              </Link>
            ))}
            {dayEvents.length === 0 && dayDues.length === 0 && <p className="text-sm text-ink-2">이 날은 비어 있어요.</p>}
            {canCreate && (
              <button type="button" onClick={() => setCreating({ mode: "direct", day: selected })} className={buttonClass("ghost", "sm", "self-start")}>
                <Plus className="size-4" />이 날 약속 잡기
              </button>
            )}
          </div>

          {waiting.length > 0 && (
            <div className={styles.panel}>
              <h3 className="text-xs font-semibold text-ink-3">응답이 필요해요 {waiting.length}</h3>
              {waiting.slice(0, 4).map((e) => (
                <Link key={e.id} href={`/s/${spaceId}/m/${e.id}`} className={styles.item}>
                  <strong>{e.title}</strong>
                  <span>{e.kind === "appointment" ? `${shortDay(e.start)} · 참석 여부` : "가능한 날 칠하기"}</span>
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>

      {creating && (
        <AppointmentDialog spaceId={spaceId} today={today} mode={creating.mode} day={creating.day} initialTitle={creating.title} initialLocation={creating.location} preview={preview} onClose={closeDialog} />
      )}
    </section>
  );
}
