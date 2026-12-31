"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { X } from "lucide-react";

import { buttonClass } from "@/components/ui/Button";
import { createAppointment, updateAppointment } from "@/lib/actions/appointments";
import { MAX_REPEAT_WEEKS } from "@/lib/appointments";
import { createMeeting } from "@/lib/actions/meetings";
import { addDays, daysInclusive } from "@/lib/calendar-dates";
import { cn } from "@/lib/utils";

export type EditingAppointment = {
  meetingId: string;
  version: number;
  title: string;
  location: string;
  memo: string;
  start: string;
  end: string;
  from: string | null;
  to: string | null;
};

type Props = {
  spaceId: string;
  today: string;
  /** 처음 고를 방식 */
  mode?: "direct" | "poll";
  /** 캘린더에서 고른 날 */
  day?: string;
  editing?: EditingAppointment;
  initialTitle?: string;
  initialLocation?: string;
  preview?: boolean;
  onClose: () => void;
};

const FIELD = "ui-input h-11 w-full min-w-0 rounded-lg bg-surface px-3 text-[15px] text-ink ring-1 ring-inset ring-line focus:ring-2 focus:ring-accent focus:outline-none md:h-10 md:text-sm";
const LABEL = "flex min-w-0 flex-col gap-1 text-xs text-ink-2";

/** 그룹 약속 창. 날짜가 정해졌으면 바로 잡고, 아니면 날짜 조율을 연다. 열릴 때만 마운트한다. */
export function AppointmentDialog({ spaceId, today, mode = "direct", day, editing, initialTitle, initialLocation, preview = false, onClose }: Props) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const first = editing?.start ?? (day && day >= today ? day : today);
  const [tab, setTab] = useState(mode);
  const [title, setTitle] = useState(editing?.title ?? initialTitle ?? "");
  const [location, setLocation] = useState(editing?.location ?? initialLocation ?? "");
  const [memo, setMemo] = useState(editing?.memo ?? "");
  const [start, setStart] = useState(first);
  const [end, setEnd] = useState(editing?.end ?? first);
  const [allDay, setAllDay] = useState(editing ? editing.from === null : false);
  const [from, setFrom] = useState(editing?.from ?? "19:00");
  const [to, setTo] = useState(editing?.to ?? "21:00");
  const [createNote, setCreateNote] = useState(true);
  const [repeatWeeks, setRepeatWeeks] = useState(1);
  const [windowEnd, setWindowEnd] = useState(addDays(first, 13));
  const [spanDays, setSpanDays] = useState(1);
  const [respondBy, setRespondBy] = useState("");
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
  }, []);

  const direct = Boolean(editing) || tab === "direct";
  const multiDay = end > start;

  function submit() {
    setError("");
    if (!title.trim()) return setError("약속 이름을 입력해 주세요.");
    if (preview) return onClose();
    const times = { start, end, from: allDay || multiDay ? null : from, to: allDay || multiDay ? null : to };
    startTransition(async () => {
      try {
        const result = editing
          ? await updateAppointment({ meetingId: editing.meetingId, version: editing.version, title, location, memo, ...times })
          : direct
            ? await createAppointment({ spaceId, title, location, memo, createNote, repeatWeeks, ...times })
            : await createMeeting({
                spaceId, title, location, memo, spanDays,
                windowStart: start, windowEnd,
                respondBy: respondBy ? `${respondBy}:00+09:00` : null,
              });
        if (!result.ok) return setError(result.message);
        onClose();
        // 조율은 곧바로 칠해야 하므로 그 화면으로 보내고, 약속은 캘린더에 남는다.
        if (!editing && !direct) router.push(`/s/${spaceId}/m/${result.id}`);
        else router.refresh();
      } catch {
        setError("저장하지 못했어요. 연결을 확인하고 다시 시도해 주세요.");
      }
    });
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby="appointment-title"
      onClose={onClose}
      onCancel={(event) => { if (pending) event.preventDefault(); }}
      className="m-auto max-h-[calc(100dvh-1.5rem)] w-[26rem] max-w-[calc(100%-1.5rem)] overflow-y-auto rounded-[var(--radius-dialog)] border border-line bg-surface p-0 text-ink shadow-[var(--shadow-float)] backdrop:bg-ink/40"
    >
      <form className="flex flex-col gap-3 p-5" onSubmit={(event) => { event.preventDefault(); submit(); }}>
        <div className="flex items-center gap-3">
          <h2 id="appointment-title" className="flex-1 text-base font-semibold">{editing ? "약속 수정" : "그룹 약속"}</h2>
          <button type="button" aria-label="닫기" onClick={onClose} disabled={pending} className="grid size-9 place-items-center rounded-md text-ink-3 hover:bg-surface-2"><X className="size-4" /></button>
        </div>

        {!editing && (
          <div role="radiogroup" aria-label="약속 방식" className="grid grid-cols-2 gap-1 rounded-lg bg-surface-2 p-0.5">
            {([["direct", "바로 잡기"], ["poll", "날짜 조율"]] as const).map(([value, label]) => (
              <button key={value} type="button" role="radio" aria-checked={tab === value} onClick={() => { setTab(value); setError(""); }}
                className={cn("min-h-10 rounded-md text-sm md:min-h-8", tab === value ? "bg-surface font-semibold text-ink" : "text-ink-3")}>
                {label}
              </button>
            ))}
          </div>
        )}

        <input autoFocus aria-label="약속 이름" placeholder="약속 이름" maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} className={FIELD} />

        {direct ? (
          <>
            <div className="grid grid-cols-2 gap-2">
              <label className={LABEL}>날짜<input type="date" required min={editing ? undefined : today} value={start}
                onChange={(e) => { const v = e.target.value; setStart(v); if (end < v || start === end) setEnd(v); }} className={FIELD} /></label>
              <label className={LABEL}>끝나는 날<input type="date" required min={start} max={start ? addDays(start, 6) : undefined} value={end} onChange={(e) => setEnd(e.target.value)} className={FIELD} /></label>
            </div>
            {multiDay ? (
              <p className="text-xs text-ink-3">{editing?.from && editing.start === start && editing.end === end ? `정해 둔 시각(${editing.from}–${editing.to})은 그대로 둡니다. 날짜를 바꾸면 종일이 돼요.` : "여러 날 약속은 종일로 잡아요."}</p>
            ) : (
              <>
                {!allDay && (
                  <div className="grid grid-cols-2 gap-2">
                    <label className={LABEL}>시작<input type="time" required value={from} onChange={(e) => setFrom(e.target.value)} className={FIELD} /></label>
                    <label className={LABEL}>종료<input type="time" required value={to} onChange={(e) => setTo(e.target.value)} className={FIELD} /></label>
                  </div>
                )}
                <label className="flex min-h-9 items-center gap-2 text-sm"><input type="checkbox" checked={allDay} onChange={(e) => setAllDay(e.target.checked)} />종일</label>
              </>
            )}
          </>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-2">
              <label className={LABEL}>후보 시작<input type="date" required min={today} value={start}
                onChange={(e) => { const v = e.target.value; setStart(v); if (v && windowEnd < v) setWindowEnd(addDays(v, 13)); }} className={FIELD} /></label>
              <label className={LABEL}>후보 끝<input type="date" required min={start} value={windowEnd} onChange={(e) => setWindowEnd(e.target.value)} className={FIELD} /></label>
            </div>
            <label className={LABEL}>필요한 날 수
              <select value={spanDays} onChange={(e) => setSpanDays(Number(e.target.value))} className={FIELD}>
                {Array.from({ length: Math.max(1, Math.min(7, start && windowEnd >= start ? daysInclusive(start, windowEnd) : 1)) }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n === 1 ? "하루" : `연속 ${n}일`}</option>)}
              </select>
            </label>
            <label className={LABEL}>응답 마감 (선택)<input type="datetime-local" value={respondBy} onChange={(e) => setRespondBy(e.target.value)} className={FIELD} /></label>
          </>
        )}

        {direct && !editing && (
          <label className={LABEL}>반복
            <select value={repeatWeeks} onChange={(e) => setRepeatWeeks(Number(e.target.value))} className={FIELD}>
              <option value={1}>반복 안 함</option>
              {Array.from({ length: MAX_REPEAT_WEEKS - 1 }, (_, i) => i + 2).map((n) => <option key={n} value={n}>매주 {n}회</option>)}
            </select>
          </label>
        )}

        <input aria-label="장소" placeholder="장소 또는 링크 (선택)" maxLength={200} value={location} onChange={(e) => setLocation(e.target.value)} className={FIELD} />
        <textarea aria-label="메모" placeholder="메모 (선택)" maxLength={4000} rows={2} value={memo} onChange={(e) => setMemo(e.target.value)} className={cn(FIELD, "h-auto py-2 md:h-auto")} />
        {direct && !editing && <label className="flex min-h-9 items-center gap-2 text-sm"><input type="checkbox" checked={createNote} onChange={(e) => setCreateNote(e.target.checked)} />회의록 노트도 만들기{repeatWeeks > 1 ? " (첫 회차)" : ""}</label>}
        {direct && !editing && repeatWeeks > 1 && <p className="text-xs text-ink-3">회차마다 따로 참석을 받고, 수정·취소도 하나씩 해요.</p>}

        {error && <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">{error}</p>}
        <button type="submit" disabled={pending} className={buttonClass("primary", "md", "w-full")}>
          {pending ? "저장 중…" : editing ? "수정" : direct ? "약속 잡기" : "조율 시작"}
        </button>
      </form>
    </dialog>
  );
}
