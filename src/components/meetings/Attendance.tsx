"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { buttonClass } from "@/components/ui/Button";
import { setAttendance } from "@/lib/actions/appointments";
import type { MeetingDetail } from "@/lib/meeting-data";
import { cn, todayInSeoul } from "@/lib/utils";

import { AppointmentDialog } from "./AppointmentDialog";

const CHOICES = [["yes", "참석"], ["maybe", "미정"], ["no", "불참"]] as const;
const LABEL = { yes: "참석", maybe: "미정", no: "불참" } as const;
const TONE = { yes: "bg-ok-soft text-ok", maybe: "bg-warn-soft text-warn", no: "bg-danger-soft text-danger" } as const;

/** 확정된 약속의 참석 응답과 수정. 참석은 약속 시작일의 응답이라 조율 때 칠한 답이 초기값이 된다. */
export function Attendance({ detail, spaceId, preview = false }: { detail: MeetingDetail; spaceId: string; preview?: boolean }) {
  const router = useRouter();
  const { meeting, members, myUserId, canManage } = detail;
  const answers = detail.votes[meeting.confirmedStart!] ?? {};
  const [mine, setMine] = useState(answers[myUserId]);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();
  const current = (id: string) => (id === myUserId ? mine : answers[id]);

  function choose(answer: "yes" | "maybe" | "no") {
    const previous = mine;
    setMine(answer);
    setError("");
    if (preview) return;
    startTransition(async () => {
      try {
        const result = await setAttendance({ meetingId: meeting.id, answer });
        if (!result.ok) { setMine(previous); setError(result.message); }
        else router.refresh();
      } catch {
        setMine(previous);
        setError("저장하지 못했어요. 다시 시도해 주세요.");
      }
    });
  }

  return (
    <section aria-label="참석 여부" className="flex flex-col gap-3 rounded-[var(--radius-panel)] border border-line bg-surface p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="mr-auto text-sm font-semibold">참석 {members.filter((m) => current(m.id) === "yes").length}/{members.length}</h2>
        {canManage && <button type="button" onClick={() => setEditing(true)} className={buttonClass("ghost", "sm")}>약속 수정</button>}
      </div>
      <div role="radiogroup" aria-label="내 참석 여부" className="grid grid-cols-3 gap-2">
        {CHOICES.map(([value, label]) => (
          <button key={value} type="button" role="radio" aria-checked={mine === value} disabled={pending} onClick={() => choose(value)}
            className={cn("min-h-11 rounded-lg border text-sm md:min-h-10", mine === value ? cn("border-current font-semibold", TONE[value]) : "border-line-2 text-ink-2 hover:bg-surface-2")}>
            {label}
          </button>
        ))}
      </div>
      <ul className="flex flex-col">
        {members.map((member) => {
          const answer = current(member.id);
          return (
            <li key={member.id} className="flex min-h-9 items-center justify-between gap-3 border-t border-line text-sm first:border-t-0">
              <span className="min-w-0 truncate">{member.name}</span>
              <span className={cn("shrink-0 rounded-md px-2 py-0.5 text-xs", answer ? TONE[answer] : "bg-surface-2 text-ink-3")}>{answer ? LABEL[answer] : "응답 없음"}</span>
            </li>
          );
        })}
      </ul>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      {editing && (
        <AppointmentDialog spaceId={spaceId} today={todayInSeoul()} preview={preview} onClose={() => setEditing(false)}
          editing={{
            meetingId: meeting.id, version: meeting.version, title: meeting.title, location: meeting.location, memo: meeting.memo,
            start: meeting.confirmedStart!, end: meeting.confirmedEnd!, from: meeting.confirmedFrom, to: meeting.confirmedTo,
          }} />
      )}
    </section>
  );
}
