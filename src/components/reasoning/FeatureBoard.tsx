"use client";

/**
 * 화면별 기능 보드. 결론 카드(=기능)를 화면 칸에 끌어다 놓아 "어느 페이지에 들어가는가"를 정한다.
 * 칸은 따로 저장하지 않는다 — 기능에 적힌 화면 이름을 모은 것이다. 한 곳에만 저장(원칙 4).
 */
import { useMemo, useState } from "react";
import type { Flag } from "@/lib/reasoning";
import { cn } from "@/lib/utils";
import { PRIORITY_LABEL, nodeTitle, type State } from "./model";
import s from "./ReasonWeb.module.css";

const NONE = "";

export function FeatureBoard({ state, flags, sel, onPick, onMovePage }: {
  state: State; flags: Map<string, Flag[]>; sel: string | null;
  onPick: (id: string) => void; onMovePage: (id: string, page: string) => void;
}) {
  const [over, setOver] = useState<string | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const features = useMemo(() => Object.values(state.nodes).filter((n) => n.feature), [state.nodes]);
  const cols = useMemo(() => {
    const pages = new Set(state.pages);
    for (const n of features) if (n.feature!.page) pages.add(n.feature!.page);
    return [NONE, ...[...pages].sort((a, b) => a.localeCompare(b, "ko"))];
  }, [features, state.pages]);
  if (!features.length) return null;

  return (
    <section className={s.board} aria-label="화면별 기능">
      <div className={s.bh}>
        <h2>화면별 기능</h2>
        <span>기능 카드를 끌어 화면 칸에 놓으세요 · 새 화면은 카드 정리 패널의 「화면」에 이름을 적으면 생겨요</span>
      </div>
      <div className={s.cols}>
        {cols.map((page) => {
          const items = features.filter((n) => n.feature!.page === page);
          return (
            <div key={page || "none"} className={cn(s.col, over === page && s.over)}
              onDragOver={(e) => { if (dragId) { e.preventDefault(); setOver(page); } }}
              onDragLeave={() => setOver((o) => (o === page ? null : o))}
              onDrop={(e) => {
                e.preventDefault();
                const id = e.dataTransfer.getData("text/plain") || dragId;
                setOver(null); setDragId(null);
                if (id && state.nodes[id]?.feature && state.nodes[id].feature!.page !== page) onMovePage(id, page);
              }}>
              <h3>{page || "화면 없음"}<em>{items.length}</em></h3>
              {items.map((n) => {
                const f = n.feature!, met = f.criteria.filter((c) => c.met).length;
                const fl = flags.get(n.id) ?? [];
                return (
                  <div key={n.id} role="button" tabIndex={0} draggable className={s.fc} aria-current={sel === n.id}
                    onDragStart={(e) => { e.dataTransfer.setData("text/plain", n.id); e.dataTransfer.effectAllowed = "move"; setDragId(n.id); }}
                    onDragEnd={() => { setDragId(null); setOver(null); }}
                    onClick={() => onPick(n.id)}
                    onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onPick(n.id); } }}>
                    <b>{nodeTitle(n)}</b>
                    <div className={s.badges}>
                      <span className={s.b}>{PRIORITY_LABEL[f.priority]}</span>
                      {f.status === "tidied" && <span className={s.b} data-tone="ok">정리됨</span>}
                      {fl.includes("shaky") && <span className={s.b} data-tone="warn">흔들림</span>}
                      {fl.includes("objected") && <span className={s.b} data-tone="danger">반론 있음</span>}
                      {f.criteria.length > 0 && <span className={s.b}>기준 {met}/{f.criteria.length}</span>}
                      {f.issues.total > 0 && <span className={s.b}>이슈 {f.issues.closed}/{f.issues.total}</span>}
                    </div>
                  </div>
                );
              })}
              {!items.length && <div className={s.empty}>여기에 놓기</div>}
            </div>
          );
        })}
      </div>
    </section>
  );
}
