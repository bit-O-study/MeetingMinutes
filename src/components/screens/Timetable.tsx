"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "@/components/PendingLink";
import { Plus, ChevronLeft, ChevronRight, Copy, X } from "lucide-react";
import { saveTimetable, deleteTimetable } from "@/lib/actions/timetable";
import { timetableInput, WEEKDAY_NAMES, type TimetableSlot } from "@/lib/timetable";
import { addDays } from "@/lib/calendar-dates";
import { mondayOf, slotsInWeek, timeMinutes } from "@/lib/timetable-grid";
import { TimetableGrid } from "./TimetableGrid";
import styles from "./Timetable.module.css";

type Draft = TimetableSlot;
export function Timetable({ slots, today, editId }: { slots: TimetableSlot[]; today: string; editId?: string }) {
  const router = useRouter();
  const [draft, setDraft] = useState<Draft | null>(() => slots.find(slot => slot.id === editId) ?? null);
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [monday, setMonday] = useState(() => mondayOf(slots.find(slot => slot.id === editId)?.startDate ?? today));
  const [showWeekends, setShowWeekends] = useState(false);
  const visible = slotsInWeek(slots, monday);
  const weekends = showWeekends || visible.some(slot => slot.weekday === 0 || slot.weekday === 6);
  const minutes = visible.reduce((sum,slot) => sum + timeMinutes(slot.to) - timeMinutes(slot.from), 0);
  const saving = useRef(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const titleInput = useRef<HTMLInputElement>(null);
  const editing = Boolean(draft);
  useEffect(() => {
    if (!editing) return;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialog.current?.showModal();
    titleInput.current?.focus({ preventScroll: true });
    return () => { if (opener?.isConnected) opener.focus({ preventScroll: true }); };
  }, [editing]);
  function close() {
    if (pending) return;
    const original = slots.find(slot => slot.id === draft?.id);
    const changed = draft && (original ? JSON.stringify(draft) !== JSON.stringify(original) : Boolean(draft.title.trim() || draft.memo.trim()));
    if (changed && !window.confirm("작성 중인 내용을 취소할까요?")) return;
    setDraft(null);
  }
  function open(slot?: TimetableSlot) {
    setError(""); setMessage("");
    setDraft(slot ?? { id: crypto.randomUUID(), version: 0, title: "", weekday: 1, from: "09:00", to: "10:00", startDate: today, endDate: addDays(today, 90), memo: "" });
  }
  function createAt(weekday: number, from: string, to: string) {
    setError(""); setMessage("");
    const startDate = addDays(monday, (weekday + 6) % 7);
    setDraft({ id: crypto.randomUUID(), version: 0, title: "", weekday, from, to, startDate, endDate: addDays(startDate, 90), memo: "" });
  }
  async function run(remove = false) {
    if (!draft || saving.current) return;
    const { id, version, ...input } = draft;
    if (!remove) { const parsed = timetableInput.safeParse(input); if (!parsed.success) { setError(parsed.error.issues[0].message); return; } }
    saving.current = true;
    start(async () => {
      setError("");
      try {
        const result = remove ? await deleteTimetable({ id, version }) : await saveTimetable({ id, version }, input);
        if (!result.ok) { setError(result.error); return; }
        setDraft(null); setMessage(remove ? "시간표를 삭제했어요." : "시간표를 캘린더에 반영했어요.");
        router.replace("/calendar/timetable"); router.refresh();
      } catch { setError("반영하지 못했어요. 입력 내용은 유지됩니다. 다시 시도해 주세요."); }
      finally { saving.current = false; }
    });
  }
  return <>
    <nav aria-label="일정 보기" className="schedule-tabs"><Link href="/calendar">캘린더</Link><Link href="/calendar/timetable" aria-current="page">시간표</Link></nav>
    <div className={styles.heading}><div><span className={styles.eyebrow}>모아 · 나만의 한 주</span><h1>나의 시간표</h1><p>수업부터 스터디까지 한눈에.</p></div><button className={styles.primary} onClick={() => open()}><Plus size={16} />시간 추가</button></div>
    <div className={styles.toolbar}>
      <div className={styles.weekNav}><button type="button" aria-label="이전 주" disabled={monday <= "2000-01-03"} onClick={()=>setMonday(addDays(monday,-7))}><ChevronLeft size={18}/></button><h2>{Number(monday.slice(5,7))}월 {Number(monday.slice(8))}일 – {Number(addDays(monday,6).slice(5,7))}월 {Number(addDays(monday,6).slice(8))}일</h2><button type="button" aria-label="다음 주" disabled={monday >= "2100-12-20"} onClick={()=>setMonday(addDays(monday,7))}><ChevronRight size={18}/></button><button type="button" onClick={()=>setMonday(mondayOf(today))}>이번 주</button></div>
      <label className={styles.weekendToggle}><input type="checkbox" checked={weekends} disabled={visible.some(slot=>slot.weekday===0 || slot.weekday===6)} onChange={event=>setShowWeekends(event.target.checked)}/>주말 표시</label>
    </div>
    <div className={styles.summary}><span>이번 주 <strong>{visible.length}개</strong> · <strong>{Math.floor(minutes/60)}시간{minutes%60 ? ` ${minutes%60}분` : ""}</strong></span><span>빈 칸을 누르거나 마우스로 드래그해 추가하세요.</span></div>
    {weekends && <p className={styles.swipeHint}>작은 화면에서는 시간표를 좌우로 밀어 주말까지 볼 수 있어요.</p>}
    {message && <p role="status" className="text-sm text-ok">{message}</p>}
    <TimetableGrid slots={visible} monday={monday} today={today} weekends={weekends} onCreate={createAt} onEdit={open}/>
    <p className={styles.hint}>같은 이름의 수업은 같은 색으로 표시돼요. 등록한 시간은 적용 기간 동안 캘린더에도 함께 표시됩니다.</p>
    {slots.length > 0 && <details className={styles.allSlots}><summary>등록한 시간 전체 보기 · {slots.length}개</summary><div>{slots.map(slot=><button type="button" key={slot.id} onClick={()=>open(slot)}><strong>{slot.title}</strong><span>{WEEKDAY_NAMES[(slot.weekday+6)%7]} {slot.from}–{slot.to}</span><small>{slot.startDate} ~ {slot.endDate}</small></button>)}</div></details>}
    {draft && <dialog ref={dialog} className={styles.editor} aria-labelledby="slot-title" onCancel={event => { event.preventDefault(); close(); }}><div className={styles.editorHeading}><h2 id="slot-title">{draft.version ? "시간 수정" : "시간 추가"}</h2><button type="button" aria-label="닫기" onClick={close} disabled={pending}><X size={20} /></button></div>
      <form onSubmit={event => { event.preventDefault(); void run(); }}><fieldset disabled={pending}><div className={styles.formFields}>
        <label>이름<input ref={titleInput} required maxLength={80} value={draft.title} onChange={event => setDraft({ ...draft, title: event.target.value })} placeholder="예: 프론트엔드 스터디" /></label>
        <div className={styles.fields}><label>요일<select aria-label="요일" value={draft.weekday} onChange={event => setDraft({ ...draft, weekday: Number(event.target.value) })}>{WEEKDAY_NAMES.map((name,index) => <option key={name} value={(index + 1) % 7}>{name}요일</option>)}</select></label><label>시작 시간<input required type="time" value={draft.from} onChange={event => setDraft({ ...draft, from: event.target.value })} /></label><label>종료 시간<input required type="time" value={draft.to} onChange={event => setDraft({ ...draft, to: event.target.value })} /></label></div>
        <div className={styles.fields}><label>적용 시작일<input required type="date" min="2000-01-01" max="2100-12-31" value={draft.startDate} onChange={event => setDraft({ ...draft, startDate: event.target.value })} /></label><label>적용 종료일<input required type="date" min={draft.startDate} max="2100-12-31" value={draft.endDate} onChange={event => setDraft({ ...draft, endDate: event.target.value })} /></label></div>
        <label>장소 · 메모<textarea maxLength={500} value={draft.memo} onChange={event => setDraft({ ...draft, memo: event.target.value })} placeholder="예: 공학관 201호 · 김모아 교수님" /></label>
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
        </div>
        <div className={styles.actions}>{draft.version > 0 && <><button type="button" aria-label="다른 시간으로 복사" onClick={()=>{setDraft({...draft,id:crypto.randomUUID(),version:0});setError("");}}><Copy size={16}/>복사</button><button type="button" className="text-danger" onClick={() => { if (window.confirm("이 시간표와 연결된 캘린더 반복 일정을 삭제할까요?")) void run(true); }}>삭제</button></>}<button type="button" onClick={close}>취소</button><button className={styles.primary} type="submit">{pending ? "반영 중…" : "캘린더에 적용"}</button></div>
      </fieldset></form>
    </dialog>}
  </>;
}
