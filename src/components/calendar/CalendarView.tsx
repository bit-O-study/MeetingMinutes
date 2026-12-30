"use client";

import Link from "@/components/PendingLink";
import { AlarmClock, CalendarCheck, CalendarDays, CalendarPlus, CalendarRange, Check, ChevronLeft, ChevronRight, Eye, EyeOff, Layers, List, ListChecks, ListPlus, Plus, Users } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";

import { PlannerEditor } from "@/components/screens/PlannerEditor";
import { completePlannerItem } from "@/lib/actions/planner";
import { toggleTask } from "@/lib/actions/tasks";
import { addDays, monthOf, stepMonth, startOfWeek } from "@/lib/calendar-dates";
import type { CalendarData } from "@/lib/calendar-data";
import { occursOnDay, PERSONAL_LAYER, type CalendarEntry, type LinkTarget } from "@/lib/calendar-entries";
import { monthWeeks, weekDays } from "@/lib/calendar-layout";
import type { PlannerItem } from "@/lib/planner";
import { cn } from "@/lib/utils";

import { DayPanel } from "./DayPanel";
import { layerStyle } from "./layer";
import { MobileMonth } from "./MobileMonth";
import { MonthGrid } from "./MonthGrid";
import { useStoredSet } from "./useStoredSet";
import { WeekView } from "./WeekView";
import { DateJump } from "./DateJump";
import { AgendaView } from "./AgendaView";

type Props = {
  data: CalendarData;
  linkTargets: LinkTarget[];
  view: "month" | "week" | "agenda";
  /** 월 보기에서는 처음 선택할 날, 주 보기에서는 보여 줄 주에 속한 날 */
  anchorDay: string;
  /** 서버 액션 없이 화면만 확인하는 개발용 미리보기에서 true */
  preview?: boolean;
};

const HIDE_DONE = "~done";
/** 배경 없는 작은 아이콘 버튼. 머리에 같은 무게의 상자가 늘어서지 않게 평소에는 면을 두지 않는다. */
const GHOST = "press grid size-11 sm:size-9 shrink-0 place-items-center rounded-lg text-ink-2 transition-colors hover:bg-surface-2 hover:text-ink";
const MENU = "absolute right-0 top-12 z-30 max-h-[60dvh] w-60 max-w-[calc(100vw-2.5rem)] overflow-y-auto overscroll-contain rounded-2xl bg-surface p-1.5 shadow-[var(--shadow-float)]";
const MENU_ROW = "flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-semibold hover:bg-surface-2";

/**
 * 통합 캘린더 화면.
 *
 * 데이터 모양과 배치 계산은 lib/calendar-* 가 맡고, 여기서는 상태(선택한 날, 꺼 둔 레이어, 편집 창)와
 * 화면 크기별 구성만 정한다. 모바일은 점 + 아래 목록, 데스크톱은 칩 격자 + 오른쪽 패널이다.
 * 머리는 얇은 한 줄: 월 전환기 · 오늘 | 요약 · 보기 전환 · 일정 고르기 · 새로 만들기.
 * 일정 고르기(레이어)는 평소에는 아이콘 하나로 접어 두고, 눌렀을 때만 목록이 열린다.
 */
export function CalendarView({ data, linkTargets, view, anchorDay, preview = false }: Props) {
  const router = useRouter();
  const [pendingId, setPendingId] = useState<string | null>(null);
  const toggleLock = useRef(false);
  const [, startTransition] = useTransition();
  const [error, setError] = useState("");
  const [hidden, toggleHidden] = useStoredSet("moa.calendar.hidden");
  const [selectedDay, setSelectedDay] = useState(anchorDay);
  const dayListRef = useRef<HTMLElement>(null);
  const [editor, setEditor] = useState<{ item: PlannerItem | null; kind: "event" | "task"; date: string } | null>(null);
  const createMenu = useRef<HTMLDetailsElement>(null);
  const layerMenu = useRef<HTMLDetailsElement>(null);
  const closeEditor = useCallback(() => setEditor(null), []);

  // 열린 메뉴는 바깥을 누르거나 Esc 를 누르면 닫힌다(<details> 는 스스로 닫지 않는다).
  useEffect(() => {
    const onDown = (event: PointerEvent) => {
      for (const menu of [createMenu.current, layerMenu.current]) if (menu?.open && !menu.contains(event.target as Node)) menu.open = false;
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      for (const menu of [createMenu.current, layerMenu.current]) if (menu) menu.open = false;
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, []);

  const { layers, today, month } = data;
  const toneById = useMemo(() => new Map(layers.map((layer) => [layer.id, layer.tone])), [layers]);
  const labelById = useMemo(() => new Map(layers.map((layer) => [layer.id, layer.label])), [layers]);
  const toneOf = useCallback((layerId: string) => toneById.get(layerId) ?? 0, [toneById]);
  const layerLabel = useCallback((layerId: string) => labelById.get(layerId) ?? "", [labelById]);
  const spaces = useMemo(() => layers.filter((layer) => layer.id !== PERSONAL_LAYER).map((layer) => ({ id: layer.id, label: layer.label })), [layers]);

  const hideDone = hidden.has(HIDE_DONE);
  const hiddenLayers = layers.filter((layer) => hidden.has(layer.id)).length;
  const entries = useMemo(
    () => data.entries.filter((entry) => !hidden.has(entry.layerId) && !(hideDone && entry.kind === "task" && entry.done)),
    [data.entries, hidden, hideDone],
  );

  const weeks = useMemo(() => monthWeeks(month), [month]);
  const weekStart = startOfWeek(anchorDay);

  const open = useCallback(
    (entry: CalendarEntry) => {
      if (entry.source.type !== "planner") return;
      const item = data.planner.find((row) => row.id === (entry.source as { id: string }).id);
      if (item) setEditor({ item, kind: item.kind, date: selectedDay });
    },
    [data.planner, selectedDay],
  );

  const toggle = useCallback(
    (entry: CalendarEntry, done: boolean) => {
      if (preview || toggleLock.current) return;
      toggleLock.current = true;
      setError("");
      setPendingId(entry.id);
      startTransition(async () => {
        try {
          if (entry.source.type === "planner") {
            const result = await completePlannerItem({ id: entry.source.id, version: entry.source.version }, done);
            if (!result.ok) setError(result.error);
          } else if (entry.source.type === "task") {
            await toggleTask(entry.source.id, done);
          }
          router.refresh();
        } catch {
          setError("반영하지 못했습니다. 연결을 확인하고 다시 시도해 주세요.");
        } finally {
          toggleLock.current = false;
          setPendingId(null);
        }
      });
    },
    [preview, router],
  );

  const create = useCallback((kind: "event" | "task", day: string) => {
    if (createMenu.current) createMenu.current.open = false;
    setEditor({ item: null, kind, date: day });
  }, []);

  // 오늘 요약은 지금 보고 있는 달이 이번 달일 때만 의미가 있다.
  const summary = useMemo(() => {
    if (monthOf(today) !== month) return null;
    const todays = entries.filter((entry) => occursOnDay(entry, today));
    return {
      events: todays.filter((entry) => entry.kind === "event" || entry.kind === "meeting").length,
      tasks: todays.filter((entry) => entry.kind === "task" && !entry.done).length,
      overdue: entries.filter((entry) => entry.overdue && !entry.done).length,
    };
  }, [entries, month, today]);

  const isWeek = view === "week";
  const isAgenda = view === "agenda";
  const weekEnd = addDays(weekStart, 6);
  const base = preview ? "/dev/calendar" : "/calendar";
  // 열 수 있는 기간(2000~2100년) 끝에서는 그 주에 머문다.
  const weekHrefAt = (day: string) => `${base}?view=week&day=${day < "2000-01-01" || day > "2100-12-31" ? anchorDay : day}`;
  const prevHref = isWeek ? weekHrefAt(addDays(weekStart, -7)) : `${base}?view=${view}&month=${stepMonth(month, -1)}`;
  const nextHref = isWeek ? weekHrefAt(addDays(weekStart, 7)) : `${base}?view=${view}&month=${stepMonth(month, 1)}`;
  const todayHref = `${base}?view=${view}&day=${today}`;
  const monthHref = `${base}?day=${selectedDay}`;
  const weekHref = `${base}?view=week&day=${selectedDay}`;

  const panel = (
    <DayPanel
      day={selectedDay}
      today={today}
      entries={entries}
      toneOf={toneOf}
      layerLabel={layerLabel}
      pendingId={pendingId}
      onOpenEntry={open}
      onToggle={toggle}
      onCreate={create}
    />
  );

  return (
    <div className="calendar-page mx-auto flex w-full flex-col gap-5 px-5 py-6">
      <nav aria-label="일정 보기" className="schedule-tabs"><Link href="/calendar" aria-current="page">캘린더</Link><Link href="/calendar/timetable">시간표</Link></nav>
      <header className="flex flex-wrap items-center gap-x-2 gap-y-2">
        <div className="flex items-center">
          <Link href={prevHref} aria-label={isWeek ? "이전 주" : "이전 달"} className={cn(GHOST,"max-sm:w-9")}><ChevronLeft className="size-[1.15rem]" /></Link>
          <h1
            className="flex min-w-[5rem] items-baseline justify-center gap-1.5 px-1"
            aria-label={isWeek ? `${weekStart} 부터 ${weekEnd} 까지` : `${month.slice(0, 4)}년 ${Number(month.slice(5))}월`}
          >
            {isWeek ? (
              <span className="text-lg font-semibold tabular-nums tracking-tight">{Number(weekStart.slice(5, 7))}.{Number(weekStart.slice(8))}<span className="mx-1 font-medium text-ink-3">–</span>{Number(weekEnd.slice(5, 7))}.{Number(weekEnd.slice(8))}</span>
            ) : (
              <>
                <span className="text-lg font-semibold tracking-tight">{Number(month.slice(5))}월</span>
                <span className="text-[13px] font-medium tabular-nums text-ink-3">{month.slice(0, 4)}</span>
              </>
            )}
          </h1>
          <Link href={nextHref} aria-label={isWeek ? "다음 주" : "다음 달"} className={cn(GHOST,"max-sm:w-9")}><ChevronRight className="size-[1.15rem]" /></Link>
        </div>
        {/* 주소가 그대로면 화면이 새로 만들어지지 않는다. 고른 날도 직접 옮긴다. */}
        <Link href={todayHref} onClick={() => setSelectedDay(today)} aria-label="오늘로" className="press inline-flex h-11 sm:h-8 items-center rounded-lg px-2 text-[13px] font-semibold text-accent transition-colors hover:bg-accent-soft">오늘</Link>
        <DateJump day={selectedDay} view={view} base={base} className={GHOST} onJump={setSelectedDay} />

        <div className="ml-auto flex max-w-full flex-wrap items-center justify-end gap-1 max-sm:basis-full">
          {summary && (
            <p className="mr-2 flex items-center gap-2.5 text-xs font-semibold tabular-nums text-ink-2 max-sm:hidden" aria-label={`오늘 일정 ${summary.events}개, 할 일 ${summary.tasks}개, 지연 ${summary.overdue}개`}>
              <span className="inline-flex items-center gap-1" title="오늘 일정"><CalendarDays aria-hidden="true" className="size-3.5 text-ink-3" />{summary.events}</span>
              <span className="inline-flex items-center gap-1" title="오늘 할 일"><ListChecks aria-hidden="true" className="size-3.5 text-ink-3" />{summary.tasks}</span>
              {summary.overdue > 0 && <span className="inline-flex items-center gap-1 text-danger" title="지연"><AlarmClock aria-hidden="true" className="size-3.5" />{summary.overdue}</span>}
            </p>
          )}
          <nav aria-label="보기 방식" className="mr-1 inline-flex rounded-lg bg-surface-2 p-0.5">
            <Link href={monthHref} aria-label="월 보기" title="월" aria-current={view === "month" ? "page" : undefined} className={cn("grid h-11 w-9 sm:size-8 place-items-center rounded-lg transition-colors", view === "month" ? "bg-surface text-accent" : "text-ink-3 hover:text-ink")}><CalendarDays className="size-4" /></Link>
            <Link href={weekHref} aria-label="주 보기" title="주" aria-current={isWeek ? "page" : undefined} className={cn("grid h-11 w-9 sm:size-8 place-items-center rounded-lg transition-colors", isWeek ? "bg-surface text-accent" : "text-ink-3 hover:text-ink")}><CalendarRange className="size-4" /></Link>
            <Link href={`${base}?view=agenda&day=${selectedDay}`} aria-label="목록 보기" title="목록" aria-current={isAgenda ? "page" : undefined} className={cn("grid h-11 w-9 sm:size-8 place-items-center rounded-lg transition-colors", isAgenda ? "bg-surface text-accent" : "text-ink-3 hover:text-ink")}><List className="size-4" /></Link>
          </nav>

          <details ref={layerMenu} className="relative">
            <summary aria-label="보여 줄 일정" title="보여 줄 일정" className={cn(GHOST, "relative cursor-pointer list-none [&::-webkit-details-marker]:hidden")}>
              <Layers className="size-[1.05rem]" />
              {(hiddenLayers > 0 || hideDone) && <span aria-hidden="true" className="absolute right-1 top-1 size-2 rounded-full bg-accent ring-2 ring-ground" />}
            </summary>
            <div className={MENU} role="group" aria-label="보여 줄 일정">
              {layers.map((layer) => {
                const on = !hidden.has(layer.id);
                return (
                  <button key={layer.id} type="button" aria-pressed={on} onClick={() => toggleHidden(layer.id)} style={layerStyle(layer.tone)} className={MENU_ROW}>
                    <i aria-hidden="true" className={cn("size-2.5 shrink-0 rounded-full", on ? "bg-[var(--c)]" : "border-[1.5px] border-[var(--c)]")} />
                    <span className={cn("min-w-0 flex-1 truncate", !on && "text-ink-3 line-through")}>{layer.label}</span>
                    {on && <Check aria-hidden="true" className="size-4 shrink-0 text-accent" strokeWidth={3} />}
                  </button>
                );
              })}
              <div className="mx-2 my-1 border-t border-line" />
              <button type="button" aria-pressed={hideDone} aria-label="완료한 할 일 숨기기" onClick={() => toggleHidden(HIDE_DONE)} className={MENU_ROW}>
                {hideDone ? <EyeOff aria-hidden="true" className="size-4 shrink-0 text-ink-3" /> : <Eye aria-hidden="true" className="size-4 shrink-0 text-ink-3" />}
                <span className="min-w-0 flex-1">완료 숨기기</span>
                {hideDone && <Check aria-hidden="true" className="size-4 shrink-0 text-accent" strokeWidth={3} />}
              </button>
            </div>
          </details>

          {/* 링크로 날짜를 모으는 투표. 휴대폰에서는 사이드바가 없어 여기가 유일한 진입점이라 숨기지 않는다. */}
          <Link href="/polls" aria-label="일정 투표" title="일정 투표" className={GHOST}><CalendarCheck className="size-[1.05rem]" /></Link>

          <Link href="/tasks" aria-label="할 일 목록" title="할 일 목록" className={cn(GHOST, "max-sm:hidden")}><ListChecks className="size-[1.05rem]" /></Link>

          <details ref={createMenu} className="relative ml-1">
            <summary aria-label="새로 만들기" title="새로 만들기" className="press grid size-11 sm:size-9 cursor-pointer list-none place-items-center rounded-lg bg-accent text-on-accent transition-[filter] hover:brightness-105 [&::-webkit-details-marker]:hidden">
              <Plus className="size-[1.15rem]" strokeWidth={2.6} />
            </summary>
            <div className={MENU}>
              <button type="button" onClick={() => create("event", selectedDay)} className={MENU_ROW}><CalendarPlus className="size-[1.1rem] text-accent" aria-hidden="true" />일정</button>
              <button type="button" onClick={() => create("task", selectedDay)} className={MENU_ROW}><ListPlus className="size-[1.1rem] text-accent" aria-hidden="true" />할 일</button>
              {spaces.length > 0 && <p className="mx-3 mt-1 border-t border-line pt-2 text-xs font-semibold text-ink-3">그룹 약속</p>}
              {spaces.map((space) => (
                <Link key={space.id} href={`/s/${space.id}?tab=meetings&new=1&start=${selectedDay}`} className={MENU_ROW}><Users className="size-[1.1rem] text-accent" aria-hidden="true" /><span className="min-w-0 truncate">{space.label}</span></Link>
              ))}
            </div>
          </details>
        </div>
      </header>

      {error && <p role="alert" className="rounded-2xl bg-danger-soft px-4 py-2.5 text-sm font-semibold text-danger">{error}</p>}

      {isAgenda ? <AgendaView month={month} today={today} entries={entries} toneOf={toneOf} layerLabel={layerLabel} pendingId={pendingId} onOpenEntry={open} onToggle={toggle} onCreate={create} /> : <div className={cn("grid gap-4", !isWeek && "lg:grid-cols-[minmax(0,1fr)_21rem]")}>
        <div className="min-w-0 overflow-hidden rounded-3xl bg-surface">
          {/* 큰 화면: 월 격자(768px~) / 주간 시간표(1024px~, 칸이 좁으면 겹친 일정을 읽을 수 없다) */}
          <div className={cn("hidden", isWeek ? "lg:block" : "md:block")}>
            {isWeek ? (
              <WeekView weekStart={weekStart} entries={entries} toneOf={toneOf} today={today} selectedDay={selectedDay} onSelectDay={setSelectedDay} onShowMore={(day) => { setSelectedDay(day); requestAnimationFrame(() => dayListRef.current?.scrollIntoView({ block: "start" })); }} onOpenEntry={open} />
            ) : (
              <MonthGrid month={month} weeks={weeks} entries={entries} toneOf={toneOf} selectedDay={selectedDay} today={today} onSelectDay={setSelectedDay} onOpenEntry={open} />
            )}
          </div>
          {/* 작은 화면: 점이 찍힌 월 + 아래 목록. 주 보기는 하루씩 쌓은 목록 */}
          <div className={isWeek ? "lg:hidden" : "md:hidden"}>
            {isWeek ? (
              <div className="flex flex-col gap-6 p-4">
                {weekDays(weekStart).map((day) => (
                  <DayPanel key={day} day={day} today={today} entries={entries} toneOf={toneOf} layerLabel={layerLabel} pendingId={pendingId} onOpenEntry={open} onToggle={toggle} onCreate={create} />
                ))}
              </div>
            ) : (
              <div className="pt-2">
                <MobileMonth month={month} weeks={weeks} entries={entries} toneOf={toneOf} selectedDay={selectedDay} today={today} onSelectDay={setSelectedDay} />
              </div>
            )}
          </div>
        </div>

        <aside ref={dayListRef} className={cn("min-w-0 scroll-mt-4", isWeek && "max-lg:hidden")}>
          <div className={cn("rounded-3xl bg-surface p-5", !isWeek && "lg:sticky lg:top-4")}>{panel}</div>
        </aside>
      </div>}

      {editor && <PlannerEditor key={editor.item?.id ?? `new-${editor.kind}-${editor.date}`} item={editor.item} kind={editor.kind} date={editor.date} linkTargets={linkTargets} scheduledEntries={data.entries} onClose={closeEditor} />}
    </div>
  );
}
