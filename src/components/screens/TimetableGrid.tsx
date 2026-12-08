"use client";
import { useRef, useState, type CSSProperties } from "react";
import { addDays } from "@/lib/calendar-dates";
import { WEEKDAY_NAMES, type TimetableSlot } from "@/lib/timetable";
import { gridHours, minuteTime, slotTone, timeMinutes } from "@/lib/timetable-grid";
import styles from "./Timetable.module.css";

type Selection = { day: number; from: number; to: number };
export function TimetableGrid({ slots, monday, today, weekends, onCreate, onEdit }: {
  slots: TimetableSlot[]; monday: string; today: string; weekends: boolean;
  onCreate: (day: number, from: string, to: string) => void; onEdit: (slot: TimetableSlot) => void;
}) {
  const { start, end } = gridHours(slots);
  const count = (end - start) * 2;
  const [selection, setSelection] = useState<Selection | null>(null);
  const drag = useRef<Selection | null>(null);
  const moved = useRef(false);
  const days = weekends ? 7 : 5;
  const finish = () => {
    const value = drag.current;
    drag.current = null; setSelection(null);
    if (value) { moved.current = true; onCreate(value.day, minuteTime(start * 60 + Math.min(value.from, value.to) * 30), minuteTime(Math.min(1439, start * 60 + (Math.max(value.from, value.to) + 1) * 30))); }
  };
  return <div className={styles.board} data-weekends={weekends} role="region" aria-label="주간 시간표" style={{ "--days": days, "--rows": count } as CSSProperties}>
    <div className={styles.boardHeader}><span className={styles.axisTitle}>시간</span>{WEEKDAY_NAMES.slice(0, days).map((name, index) => {
      const date = addDays(monday, index);
      return <div key={name} className={date === today ? styles.today : ""}><strong>{name}</strong><span>{Number(date.slice(5,7))}.{Number(date.slice(8))}</span></div>;
    })}</div>
    <div className={styles.boardBody}>
      <div className={styles.timeAxis}>{Array.from({length:end-start},(_,index)=><span key={index} style={{top:`${index * 88}px`}}>{String(start+index).padStart(2,"0")}</span>)}</div>
      {WEEKDAY_NAMES.slice(0,days).map((name,index)=>{
        const day=(index+1)%7;
        return <div key={name} className={styles.dayColumn} aria-label={`${name}요일 시간 칸`}
          onPointerMove={event=>{
            if (!drag.current || drag.current.day !== day) return;
            const row=Math.max(0,Math.min(count-1,Math.floor((event.clientY-event.currentTarget.getBoundingClientRect().top)/44)));
            moved.current = moved.current || row !== drag.current.from;
            drag.current={...drag.current,to:row};setSelection(drag.current);
          }} onPointerUp={finish} onPointerCancel={()=>{drag.current=null;setSelection(null);}}>
          {Array.from({length:count},(_,row)=>{
            const from=minuteTime(start*60+row*30), to=minuteTime(Math.min(1439,start*60+(row+1)*30));
            return <button key={row} type="button" className={styles.cell} aria-label={`${name}요일 ${from} 시간 추가`} tabIndex={row === 0 ? 0 : -1}
              onPointerDown={event=>{
                if(event.pointerType !== "mouse" || event.button !== 0) { moved.current=false; return; }
                drag.current={day,from:row,to:row};moved.current=false;setSelection(drag.current);
                event.currentTarget.parentElement?.setPointerCapture(event.pointerId);
              }}
              onClick={event=>{if(!moved.current || event.detail===0) onCreate(day,from,to);moved.current=false;}}
              onKeyDown={event=>{
                const direction=event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
                if(direction){event.preventDefault();const buttons=event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>(`button.${styles.cell}`);buttons?.[Math.max(0,Math.min(count-1,row+direction))]?.focus();}
              }} />;
          })}
          {selection?.day === day && <div className={styles.selection} style={{top:Math.min(selection.from,selection.to)*44,height:(Math.abs(selection.to-selection.from)+1)*44}} />}
          {slots.filter(slot=>slot.weekday===day).map(slot=> <button type="button" key={slot.id} className={styles.classBlock} data-tone={slotTone(slot.title)}
            style={{top:(timeMinutes(slot.from)-start*60)/30*44+2,height:Math.max(20,(timeMinutes(slot.to)-timeMinutes(slot.from))/30*44-4)}}
            aria-label={`${name}요일 ${slot.from}–${slot.to}, ${slot.title}${slot.memo ? `, ${slot.memo}` : ""}, 수정`}
            title={`${slot.title}\n${slot.from}–${slot.to}\n${slot.memo}`}
            onClick={()=>onEdit(slot)}><strong>{slot.title}</strong><span>{slot.from}–{slot.to}</span>{slot.memo && <small>{slot.memo}</small>}</button>)}
        </div>;
      })}
    </div>
  </div>;
}
