"use client";

import { CalendarSearch, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

/** 여러 달을 넘기지 않아도 원하는 날짜로 바로 가고, 현재 보기 방식을 유지한다. */
export function DateJump({ day, view, base, className, onJump }: { day: string; onJump: (day: string) => void; view: "month" | "week" | "agenda"; base: string; className: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const dateInput = useRef<HTMLInputElement>(null);
  const [date, setDate] = useState(day);
  const router = useRouter();
  return <>
    <button type="button" aria-label="날짜로 이동" title="날짜로 이동" className={className} onClick={() => { setDate(day); dialog.current?.showModal(); dateInput.current?.focus({ preventScroll: true }); }}><CalendarSearch className="size-5" /></button>
    <dialog ref={dialog} aria-labelledby="date-jump-title" className="m-auto w-80 max-w-[calc(100%-2rem)] rounded-2xl border border-line bg-surface p-5 text-ink shadow-float backdrop:bg-ink/40">
      <form onSubmit={event => { event.preventDefault(); dialog.current?.close(); onJump(date); router.push(`${base}?view=${view}&day=${date}`); }} className="flex flex-col gap-4">
        <div className="flex items-center justify-between gap-3"><h2 id="date-jump-title" className="font-semibold">날짜로 이동</h2><button type="button" aria-label="닫기" onClick={() => dialog.current?.close()} className="grid size-11 place-items-center rounded-lg hover:bg-surface-2"><X className="size-5" /></button></div>
        <label className="text-sm text-ink-2">이동할 날짜<input ref={dateInput} type="date" required min="2000-01-01" max="2100-12-31" value={date} onChange={event => setDate(event.target.value)} className="mt-2 min-h-11 w-full min-w-0 rounded-lg border border-line bg-surface px-3 text-base text-ink" /></label>
        <button type="submit" className="min-h-11 rounded-lg bg-accent px-4 text-sm font-medium text-on-accent">이동</button>
      </form>
    </dialog>
  </>;
}
