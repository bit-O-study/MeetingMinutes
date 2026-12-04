"use client";

import { useState, useTransition } from "react";
import { Star } from "lucide-react";

import { setNoteFavorite } from "@/lib/actions/comments";
import { cn } from "@/lib/utils";

export function FavoriteButton({ noteId, initial }: { noteId: string; initial: boolean }) {
  const [on, setOn] = useState(initial);
  const [failed, setFailed] = useState(false);
  const [pending, startTransition] = useTransition();

  function toggle() {
    const next = !on;
    setOn(next);
    setFailed(false);
    startTransition(async () => {
      try { await setNoteFavorite(noteId, next); }
      catch { setOn(!next); setFailed(true); }
    });
  }

  return (
    <button type="button" onClick={toggle} disabled={pending} aria-pressed={on} aria-label="즐겨찾기"
      title={failed ? "저장하지 못했어요. 다시 눌러 주세요." : "즐겨찾기"}
      className={cn("grid size-8 shrink-0 place-items-center rounded-md hover:bg-surface-2 pointer-coarse:size-11", on ? "text-warn" : failed ? "text-danger" : "text-ink-3")}>
      <Star className={cn("size-4", on && "fill-current")} />
    </button>
  );
}
