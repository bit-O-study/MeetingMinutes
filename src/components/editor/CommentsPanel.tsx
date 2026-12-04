"use client";

import { useEffect, useState, useTransition } from "react";
import { X } from "lucide-react";

import { buttonClass } from "@/components/ui/Button";
import { addNoteComment, deleteNoteComment, listNoteComments, type NoteComment } from "@/lib/actions/comments";
import { relativeTime } from "@/lib/utils";

/** 노트 댓글. 열 때 한 번 읽는다 — 실시간 갱신은 하지 않는다. */
export function CommentsPanel({ noteId, onClose }: { noteId: string; onClose: () => void }) {
  const [rows, setRows] = useState<NoteComment[] | null>(null);
  const [body, setBody] = useState("");
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    let cancelled = false;
    listNoteComments(noteId).then(
      (next) => { if (!cancelled) setRows(next); },
      () => { if (!cancelled) setError("댓글을 불러오지 못했어요."); },
    );
    return () => { cancelled = true; };
  }, [noteId]);

  function run(action: () => Promise<NoteComment[]>, done?: () => void) {
    setError("");
    startTransition(async () => {
      try { setRows(await action()); done?.(); }
      catch { setError("저장하지 못했어요. 연결을 확인하고 다시 시도해 주세요."); }
    });
  }

  return (
    <aside aria-label="댓글" className="flex min-h-0 w-full flex-1 flex-col border-t border-line bg-surface lg:w-80 lg:border-t-0 lg:border-l">
      <header className="flex flex-none items-center gap-2 border-b border-line px-4 py-2">
        <h2 className="flex-1 text-sm font-semibold">댓글 {rows?.length ?? ""}</h2>
        <button type="button" aria-label="닫기" onClick={onClose} className="grid size-11 place-items-center rounded-md text-ink-3 hover:bg-surface-2 lg:size-8"><X className="size-4" /></button>
      </header>
      <ul className="min-h-0 flex-1 overflow-y-auto px-4">
        {rows === null && !error && <li className="py-3 text-xs text-ink-3">불러오는 중…</li>}
        {rows?.length === 0 && <li className="py-3 text-sm text-ink-2">아직 댓글이 없어요.</li>}
        {rows?.map((row) => (
          <li key={row.id} className="border-b border-line py-2.5 last:border-b-0">
            <p className="flex items-center gap-2 text-xs text-ink-3">
              <b className="font-semibold text-ink">{row.author}</b>
              <span>{relativeTime(row.createdAt)}</span>
              {row.mine && (
                <button type="button" disabled={pending} onClick={() => { if (window.confirm("이 댓글을 삭제할까요?")) run(() => deleteNoteComment(noteId, row.id)); }}
                  className="ml-auto min-h-8 px-1 text-danger">삭제</button>
              )}
            </p>
            <p className="mt-1 whitespace-pre-wrap text-sm [overflow-wrap:anywhere]">{row.body}</p>
          </li>
        ))}
      </ul>
      <form className="flex flex-none flex-col gap-2 border-t border-line p-3"
        onSubmit={(event) => { event.preventDefault(); if (body.trim()) run(() => addNoteComment(noteId, body), () => setBody("")); }}>
        {error && <p role="alert" className="text-xs text-danger">{error}</p>}
        <textarea aria-label="댓글 내용" value={body} maxLength={2000} rows={2} onChange={(event) => setBody(event.target.value)}
          placeholder="댓글을 남겨 보세요" className="w-full resize-none rounded-lg bg-surface px-3 py-2 text-[16px] ring-1 ring-inset ring-line focus:ring-2 focus:ring-accent focus:outline-none lg:text-sm" />
        <button type="submit" disabled={pending || !body.trim()} className={buttonClass("primary", "sm", "self-end")}>등록</button>
      </form>
    </aside>
  );
}
