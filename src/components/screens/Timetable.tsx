"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "@/components/PendingLink";
import { Plus, Pencil } from "lucide-react";
import { saveTimetable, deleteTimetable } from "@/lib/actions/timetable";
import { timetableInput, WEEKDAY_NAMES, type TimetableSlot } from "@/lib/timetable";
import { addDays } from "@/lib/calendar-dates";
import styles from "./Timetable.module.css";

type Draft = TimetableSlot;
export function Timetable({ slots, today, editId }: { slots: TimetableSlot[]; today: string; editId?: string }) {
  const router = useRouter();
  const [draft, setDraft] = useState<Draft | null>(() => slots.find(slot => slot.id === editId) ?? null);
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  function open(slot?: TimetableSlot) {
    setError(""); setMessage("");
    setDraft(slot ?? { id: crypto.randomUUID(), version: 0, title: "", weekday: 1, from: "09:00", to: "10:00", startDate: today, endDate: addDays(today, 90), memo: "" });
  }
  async function run(remove = false) {
    if (!draft) return;
    const { id, version, ...input } = draft;
    if (!remove) { const parsed = timetableInput.safeParse(input); if (!parsed.success) { setError(parsed.error.issues[0].message); return; } }
    start(async () => {
      setError("");
      try {
        const result = remove ? await deleteTimetable({ id, version }) : await saveTimetable({ id, version }, input);
        if (!result.ok) { setError(result.error); return; }
        setDraft(null); setMessage(remove ? "시간표를 삭제했어요." : "시간표를 캘린더에 반영했어요.");
        router.replace("/calendar/timetable"); router.refresh();
      } catch { setError("반영하지 못했어요. 입력 내용은 유지됩니다. 다시 시도해 주세요."); }
    });
  }
  return <>
    <nav aria-label="일정 보기" className="schedule-tabs"><Link href="/calendar">캘린더</Link><Link href="/calendar/timetable" aria-current="page">시간표</Link></nav>
    <div className={styles.heading}><div><h1>나의 시간표</h1><p>월요일부터 금요일까지, 반복되는 일정을 한눈에.</p></div><button className={styles.primary} onClick={() => open()}><Plus size={16} />시간 추가</button></div>
    <p className={styles.hint}>등록한 요일과 적용 기간에 맞춰 캘린더에도 자동으로 표시돼요.</p>
    {message && <p role="status" className="text-sm text-ok">{message}</p>}
    <div className={styles.week}>{WEEKDAY_NAMES.map((name, index) => <section key={name} className={styles.day} aria-label={`${name}요일`}><h2>{name}<small>요일</small></h2><div className={styles.slots}>
      {slots.filter(slot => slot.weekday === index + 1).map(slot => <button key={slot.id} className={`${styles.slot} ${slot.endDate < today ? styles.past : ""}`} onClick={() => open(slot)}><span>{slot.from} – {slot.to}<Pencil size={12} /></span><strong>{slot.title}</strong><small>{slot.startDate} ~ {slot.endDate}{slot.endDate < today && " · 종료"}</small>{slot.memo && <p>{slot.memo}</p>}</button>)}
      {!slots.some(slot => slot.weekday === index + 1) && <p className={styles.empty}>등록된 시간이 없어요</p>}
    </div></section>)}</div>
    {draft && <section className={styles.editor} aria-labelledby="slot-title"><h2 id="slot-title">{draft.version ? "시간 수정" : "시간 추가"}</h2>
      <form onSubmit={event => { event.preventDefault(); void run(); }}><fieldset disabled={pending}>
        <label>이름<input autoFocus required maxLength={80} value={draft.title} onChange={event => setDraft({ ...draft, title: event.target.value })} placeholder="예: 프론트엔드 스터디" /></label>
        <div className={styles.fields}><label>요일<select value={draft.weekday} onChange={event => setDraft({ ...draft, weekday: Number(event.target.value) })}>{WEEKDAY_NAMES.map((name,index) => <option key={name} value={index + 1}>{name}요일</option>)}</select></label><label>시작 시간<input required type="time" value={draft.from} onChange={event => setDraft({ ...draft, from: event.target.value })} /></label><label>종료 시간<input required type="time" value={draft.to} onChange={event => setDraft({ ...draft, to: event.target.value })} /></label></div>
        <div className={styles.fields}><label>적용 시작일<input required type="date" min="2000-01-01" max="2100-12-31" value={draft.startDate} onChange={event => setDraft({ ...draft, startDate: event.target.value })} /></label><label>적용 종료일<input required type="date" min={draft.startDate} max="2100-12-31" value={draft.endDate} onChange={event => setDraft({ ...draft, endDate: event.target.value })} /></label></div>
        <label>메모<textarea maxLength={500} value={draft.memo} onChange={event => setDraft({ ...draft, memo: event.target.value })} /></label>
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
        <div className={styles.actions}>{draft.version > 0 && <button type="button" className="text-danger" onClick={() => { if (window.confirm("이 시간표와 연결된 캘린더 반복 일정을 삭제할까요?")) void run(true); }}>삭제</button>}<button type="button" onClick={() => setDraft(null)}>취소</button><button className={styles.primary} type="submit">{pending ? "반영 중…" : "캘린더에 적용"}</button></div>
      </fieldset></form>
    </section>}
  </>;
}
