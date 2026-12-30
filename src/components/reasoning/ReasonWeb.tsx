"use client";

/**
 * 논리 거미줄 캔버스 (docs/REASON-WEB.md).
 *
 * 피그마처럼 쓰는 무한 캔버스: 빈 곳 끌기 이동, Ctrl+휠·핀치 확대, 카드 끌기·모서리로 크기,
 * 미니맵, 정돈, 전체 화면. 오른쪽은 노트 편집과 같은 2분할 패널(원칙 8)이고 아래는 화면별 기능 보드다.
 *
 * 동기화: 화면이 먼저 바뀌고(낙관적) 서버 액션은 뒤따른다. 실패하면 서버 상태를 다시 불러와
 * 화면을 맞춘다 — 여럿이 같이 고치다 어긋난 경우도 같은 길로 수습된다. 저장 버튼은 없다(원칙 5).
 */
import Link from "@/components/PendingLink";
import { memo, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as RPointerEvent } from "react";
import {
  addReasonCards, deleteReasonNode, getReasonWeb, moveReasonNodes, saveReasonFeature, setReasonRejected, updateReasonBody,
  type ReasonNode, type ReasonWebData,
} from "@/lib/actions/reasoning";
import {
  FLAG_LABEL, KIND_LABEL, canBePremise, center, junction, nodeFlags, placeConclusion, placeWhy, relatedIds, rim, snap, tidyLayout,
  type Box, type Flag,
} from "@/lib/reasoning";
import { cn } from "@/lib/utils";
import { FeatureBoard } from "./FeatureBoard";
import { FLAG_TONE, KIND_COLOR, PRIORITY_LABEL, newCard, nodeTitle, toState, toWeb, type State } from "./model";
import { ReasonPanel, type PanelApi } from "./ReasonPanel";
import s from "./ReasonWeb.module.css";

type View = { x: number; y: number; z: number };
type Move = { id: string; x: number; y: number; w: number; h: number | null };
type Toast = { msg: string; href?: string; linkLabel?: string } | null;
type Mode =
  | { kind: "pan"; cx: number; cy: number; x: number; y: number }
  | { kind: "node"; id: string; cx: number; cy: number; x: number; y: number; shift: boolean; field?: "body" | "title"; before: Move[] }
  | { kind: "size"; id: string; cx: number; cy: number; w: number; h: number; before: Move[] }
  | { kind: "pinch"; d: number; z: number }
  | null;

// 작은 화면에서는 패널이 캔버스 위에 덮이는 아래 시트가 된다(ReasonWeb.module.css와 같은 기준).
const narrow = () => typeof matchMedia !== "undefined" && matchMedia("(max-width: 600px)").matches;
const reduced = () => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
const clampW = (w: number) => Math.min(900, Math.max(120, w));
const clampH = (h: number | null) => (h == null ? null : Math.min(900, Math.max(40, h)));

export function ReasonWeb({ spaceId, spaceName, initial }: { spaceId: string; spaceName: string; initial: ReasonWebData }) {
  const [st, renderState] = useState<State>(() => toState(initial));
  /**
   * 저장과 편집은 항상 stRef(지금 값)를 읽는다. 화면이 다시 그려진 뒤에야 갱신하면
   * 방금 받은 버전을 모른 채 다음 저장을 보내 자기 자신과 충돌하고, 다시 불러오면서 새 글이 사라졌다.
   */
  const stRef = useRef(st);
  const setSt = useCallback((next: State | ((prev: State) => State)) => {
    stRef.current = typeof next === "function" ? next(stRef.current) : next;
    renderState(stRef.current);
  }, []);
  const [sizes, setSizes] = useState<Record<string, { w: number; h: number }>>({});
  const [sel, setSel] = useState<string | null>(null);
  const [multi, setMulti] = useState<string[]>([]);
  const [linkMode, setLinkMode] = useState(false);
  const [view, setView] = useState<View>({ x: 0, y: 0, z: 1 });
  const viewRef = useRef(view);
  useEffect(() => { viewRef.current = view; }, [view]);
  const [cvSize, setCvSize] = useState({ w: 0, h: 0 });
  // 아래 시트가 가리는 캔버스 높이. 맞춤·가운데 정렬은 보이는 부분만 기준으로 한다.
  const [sheetH, setSheetH] = useState(0);
  const sideRef = useRef<HTMLElement>(null);
  const shownSel = useRef<string | null>(null);
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<{ id: string; field: "body" | "title" } | null>(null);
  const [full, setFull] = useState(false);
  const [keysOpen, setKeysOpen] = useState(false);
  // 작은 화면에서 기능 보드는 아래 시트로 따로 연다. 캔버스 밑에 깔면 캔버스가 반쯤 가려진다.
  const [boardOpen, setBoardOpen] = useState(false);
  const [toast, setToast] = useState<Toast>(null);
  const [saving, setSaving] = useState<"saved" | "saving" | "error">("saved");
  const [dragging, setDragging] = useState<"pan" | "node" | null>(null);
  const [confirmDel, setConfirmDel] = useState<string | null>(null);
  const [barH, setBarH] = useState(56);
  const cvRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const hitIdx = useRef(0);
  const fitted = useRef(false);
  const layoutPast = useRef<Move[][]>([]);
  const layoutFuture = useRef<Move[][]>([]);
  const [hist, setHist] = useState({ past: 0, future: 0 });
  const syncHist = useCallback(() => setHist({ past: layoutPast.current.length, future: layoutFuture.current.length }), []);

  /* ── 알림·저장 상태 ─────────────────────────────────── */
  const toastTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const say = useCallback((msg: string, extra?: Omit<NonNullable<Toast>, "msg">) => {
    setToast({ msg, ...extra });
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), extra?.href ? 6000 : 2200);
  }, []);
  const inflight = useRef(0);
  const reload = useCallback(async () => {
    try { const d = await getReasonWeb(spaceId); setSt(toState(d)); } catch { /* 다음 저장에서 다시 맞춘다 */ }
  }, [spaceId, setSt]);
  /** 서버 액션 실행. 실패하면 알리고 서버 상태로 되돌린다 — 낙관적으로 그린 것이 남아 있으면 거짓말이 된다. */
  const run = useCallback(async <T,>(p: Promise<{ ok: true; data: T } | { ok: false; error: string }>): Promise<T | undefined> => {
    inflight.current++;
    setSaving("saving");
    try {
      const r = await p;
      if (!r.ok) { say(r.error); setSaving("error"); await reload(); return undefined; }
      return r.data;
    } catch {
      say("저장하지 못했어요. 연결을 확인해 주세요.");
      setSaving("error");
      await reload();
      return undefined;
    } finally {
      inflight.current--;
      if (inflight.current === 0) setSaving((v) => (v === "error" ? v : "saved"));
    }
  }, [reload, say]);

  /** 같은 카드의 저장이 겹치면 버전 충돌이 난다. 키마다 한 번에 하나만 보내고, 그 사이 변경은 한 번 더 보낸다. */
  const queues = useRef(new Map<string, { t?: ReturnType<typeof setTimeout>; busy: boolean; again: boolean }>());
  const schedule = useCallback((key: string, fn: () => Promise<void>, delay = 600) => {
    const q = queues.current.get(key) ?? { busy: false, again: false };
    queues.current.set(key, q);
    const fire = async () => {
      if (q.busy) { q.again = true; return; }
      q.busy = true;
      try { await fn(); } finally {
        q.busy = false;
        if (q.again) { q.again = false; q.t = setTimeout(fire, 0); }
      }
    };
    clearTimeout(q.t);
    q.t = setTimeout(fire, delay);
  }, []);

  const saveBody = useCallback((id: string, delay = 600) => schedule(`b:${id}`, async () => {
    const n = stRef.current.nodes[id];
    if (!n || !n.body.trim()) return;
    const r = await run(updateReasonBody({ spaceId, id, version: n.version, body: n.body }));
    if (r) setSt((p) => (p.nodes[id] ? { ...p, nodes: { ...p.nodes, [id]: { ...p.nodes[id], version: r.version } } } : p));
  }, delay), [run, schedule, spaceId, setSt]);

  const saveFeature = useCallback((id: string, delay = 600) => schedule(`f:${id}`, async () => {
    const f = stRef.current.nodes[id]?.feature;
    if (!f || !f.title.trim()) return;
    const r = await run(saveReasonFeature({ spaceId, nodeId: id, version: f.version, title: f.title, page: f.page.trim(), priority: f.priority, scopeIn: f.scopeIn, scopeOut: f.scopeOut, status: f.status }));
    if (r) setSt((p) => (p.nodes[id]?.feature ? { ...p, nodes: { ...p.nodes, [id]: { ...p.nodes[id], feature: { ...p.nodes[id].feature!, version: r.version } } } } : p));
  }, delay), [run, schedule, spaceId, setSt]);

  const patchNode = useCallback((id: string, patch: Partial<ReasonNode> | ((node: ReasonNode) => Partial<ReasonNode>)) => {
    setSt((p) => (p.nodes[id] ? { ...p, nodes: { ...p.nodes, [id]: { ...p.nodes[id], ...(typeof patch === "function" ? patch(p.nodes[id]) : patch) } } } : p));
  }, [setSt]);

  /* ── 파생 값 ─────────────────────────────────────────── */
  const web = useMemo(() => toWeb(st), [st]);
  const flags = useMemo(() => new Map(Object.keys(st.nodes).map((id) => [id, nodeFlags(web, id)])), [web, st.nodes]);
  const related = useMemo(() => (sel && st.nodes[sel] && !linkMode && !multi.length ? relatedIds(web, sel) : null), [sel, st.nodes, linkMode, multi.length, web]);
  const hits = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return null;
    return Object.values(st.nodes).filter((n) => `${n.body} ${n.feature?.title ?? ""}`.toLowerCase().includes(q)).map((n) => n.id);
  }, [query, st.nodes]);
  const hitSet = useMemo(() => (hits ? new Set(hits) : null), [hits]);
  const box = useCallback((id: string): Box => {
    const n = st.nodes[id];
    const m = sizes[id];
    return { x: n.x, y: n.y, w: m?.w ?? n.w, h: m?.h ?? n.h ?? 90 };
  }, [st.nodes, sizes]);
  const goalId = useMemo(() => Object.values(st.nodes).find((n) => n.kind === "goal")?.id ?? null, [st.nodes]);
  const origin = useCallback((): [number, number] => (goalId ? center(box(goalId)) : [0, 0]), [goalId, box]);

  /* ── 카드 크기 측정: 선과 합류점은 실제 높이가 있어야 정확하다 ─────────── */
  const els = useRef(new Map<string, HTMLDivElement>());
  const roRef = useRef<ResizeObserver | null>(null);
  useEffect(() => {
    const ro = new ResizeObserver((entries) => {
      setSizes((prev) => {
        let next = prev;
        for (const e of entries) {
          const el = e.target as HTMLElement, id = el.dataset.k;
          if (!id) continue;
          const w = el.offsetWidth, h = el.offsetHeight;
          if (prev[id]?.w !== w || prev[id]?.h !== h) { if (next === prev) next = { ...prev }; next[id] = { w, h }; }
        }
        return next;
      });
    });
    roRef.current = ro;
    for (const el of els.current.values()) ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const register = useCallback((id: string, el: HTMLDivElement | null) => {
    if (el) { els.current.set(id, el); roRef.current?.observe(el); return; }
    const old = els.current.get(id);
    if (old) roRef.current?.unobserve(old);
    els.current.delete(id);
  }, []);
  useEffect(() => {
    const cv = cvRef.current;
    if (!cv) return;
    const ro = new ResizeObserver(() => {
      setCvSize({ w: cv.clientWidth, h: cv.clientHeight });
      if (barRef.current) setBarH(barRef.current.offsetTop + barRef.current.offsetHeight);
      setSheetH(narrow() && sideRef.current ? sideRef.current.offsetHeight : 0);
    });
    ro.observe(cv);
    if (sideRef.current) ro.observe(sideRef.current);
    return () => ro.disconnect();
  }, []);

  /* ── 보기 ────────────────────────────────────────────── */
  const anim = useRef(0);
  const animTo = useCallback((t: View) => {
    cancelAnimationFrame(anim.current);
    if (reduced()) { setView(t); return; }
    const f = viewRef.current, t0 = performance.now();
    const step = (now: number) => {
      const p = Math.min(1, (now - t0) / 320), e = 1 - (1 - p) ** 3;
      setView({ x: f.x + (t.x - f.x) * e, y: f.y + (t.y - f.y) * e, z: f.z + (t.z - f.z) * e });
      if (p < 1) anim.current = requestAnimationFrame(step);
    };
    anim.current = requestAnimationFrame(step);
  }, []);
  const bounds = useCallback(() => {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const id of Object.keys(st.nodes)) { const b = box(id); x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y); x1 = Math.max(x1, b.x + b.w); y1 = Math.max(y1, b.y + b.h); }
    return x0 > x1 ? [0, 0, 1, 1] : [x0, y0, x1, y1];
  }, [st.nodes, box]);
  const fitView = useCallback((): View => {
    const [x0, y0, x1, y1] = bounds(), W = cvSize.w, H = cvSize.h - sheetH, pad = sheetH ? 16 : 48, top = barH + 8;
    const z = Math.max(0.2, Math.min(1.1, (W - pad * 2) / (x1 - x0), (H - pad - top) / (y1 - y0)));
    return { z, x: (W - (x1 - x0) * z) / 2 - x0 * z, y: top + (H - top - pad - (y1 - y0) * z) / 2 - y0 * z };
  }, [bounds, cvSize, barH, sheetH]);
  const fit = useCallback(() => animTo(fitView()), [animTo, fitView]);
  const zoomAt = useCallback((px: number, py: number, f: number) => {
    setView((v) => { const z = Math.max(0.2, Math.min(2.5, v.z * f)); return { z, x: px - (px - v.x) * (z / v.z), y: py - (py - v.y) * (z / v.z) }; });
  }, []);
  const centerOn = useCallback((id: string) => {
    if (!st.nodes[id]) return;
    const b = box(id), z = Math.max(viewRef.current.z, 0.7);
    animTo({ z, x: cvSize.w / 2 - (b.x + b.w / 2) * z, y: (barH + cvSize.h - sheetH) / 2 - (b.y + b.h / 2) * z });
  }, [st.nodes, box, animTo, cvSize, barH, sheetH]);
  // 처음 한 번: 카드 크기를 다 잰 뒤 전체가 보이게 맞춘다. 휴대폰에서는 너무 작아지므로 목표에 맞춘다.
  useEffect(() => {
    if (fitted.current || !cvSize.w || Object.keys(sizes).length < Object.keys(st.nodes).length) return;
    fitted.current = true;
    let next: View;
    next = fitView();
    if (cvSize.w < 600 && goalId && next.z < 0.5) { const b = box(goalId), z = 0.6; next = { z, x: cvSize.w / 2 - (b.x + b.w / 2) * z, y: (barH + cvSize.h - sheetH) / 2 - (b.y + b.h / 2) * z }; }
    // 다음 프레임에 맞춘다 — 측정이 끝난 렌더 안에서 곧바로 다시 렌더하지 않게.
    requestAnimationFrame(() => setView(next));
  }, [cvSize, sizes, st.nodes, fitView, goalId, box, barH, sheetH]);
  // 작은 화면에서 카드를 고르면 시트가 화면의 60%까지 올라온다. 고른 카드가 시트에 가려지면
  // 보이는 위쪽으로 한 번만 옮긴다(고를 때마다 한 번 — 끄는 중에 화면이 따라 움직이지 않게).
  useEffect(() => {
    if (!sel) { shownSel.current = null; return; }
    if (shownSel.current === sel || !narrow() || !st.nodes[sel]) return;
    shownSel.current = sel;
    const b = box(sel), v = viewRef.current, limit = cvSize.h * 0.4 - 8;
    const top = b.y * v.z + v.y, bottom = (b.y + b.h) * v.z + v.y;
    if (bottom > limit || top < barH) animTo({ ...v, y: v.y + ((barH + limit) / 2 - (top + bottom) / 2) });
  }, [sel, st.nodes, box, cvSize, barH, animTo]);

  /* ── 위치 기록(되돌리기는 배치에만) ─────────────────────── */
  const snapshot = useCallback((ids: string[]): Move[] => ids.filter((id) => stRef.current.nodes[id]).map((id) => {
    const n = stRef.current.nodes[id];
    return { id, x: n.x, y: n.y, w: n.w, h: n.h };
  }), []);
  const sendMoves = useCallback((moves: Move[]) => {
    if (!moves.length) return;
    void run(moveReasonNodes({ spaceId, moves: moves.map((m) => ({ ...m, w: clampW(m.w), h: clampH(m.h) })) }));
  }, [run, spaceId]);
  const applyMoves = useCallback((moves: Move[]) => {
    setSt((p) => {
      const nodes = { ...p.nodes };
      for (const m of moves) if (nodes[m.id]) nodes[m.id] = { ...nodes[m.id], x: m.x, y: m.y, w: m.w, h: m.h };
      return { ...p, nodes };
    });
    sendMoves(moves);
  }, [sendMoves, setSt]);
  const remember = useCallback((before: Move[]) => { layoutPast.current.push(before); if (layoutPast.current.length > 50) layoutPast.current.shift(); layoutFuture.current = []; syncHist(); }, [syncHist]);
  const undo = useCallback(() => {
    const prev = layoutPast.current.pop();
    if (!prev) { say("되돌릴 배치 변경이 없어요"); return; }
    layoutFuture.current.push(snapshot(prev.map((m) => m.id)));
    applyMoves(prev);
    syncHist();
  }, [applyMoves, say, snapshot, syncHist]);
  const redo = useCallback(() => {
    const next = layoutFuture.current.pop();
    if (!next) return;
    layoutPast.current.push(snapshot(next.map((m) => m.id)));
    applyMoves(next);
    syncHist();
  }, [applyMoves, snapshot, syncHist]);

  /* ── 선택 ────────────────────────────────────────────── */
  const pick = useCallback((id: string, add: boolean) => {
    setConfirmDel(null);
    if (!add) { setMulti([]); setSel(id); return; }
    const n = stRef.current.nodes[id];
    if (!n || !canBePremise(n.kind)) { say("목표와 반론은 전제로 쓸 수 없어요"); return; }
    setMulti((m) => {
      let next = m.length ? m : sel && sel !== id && stRef.current.nodes[sel] && canBePremise(stRef.current.nodes[sel].kind) ? [sel] : [];
      next = [...next.filter((x) => x !== id), id];
      return next.slice(-2);
    });
    setSel(id);
  }, [say, sel]);
  const clearSel = useCallback(() => { setSel(null); setMulti([]); setLinkMode(false); setConfirmDel(null); }, []);
  const toggleLink = useCallback((on?: boolean) => {
    setLinkMode((cur) => {
      const v = on ?? !cur;
      if (v) { const n = sel ? stRef.current.nodes[sel] : null; setMulti(n && canBePremise(n.kind) ? [n.id] : []); say("전제로 쓸 카드를 누르세요"); }
      else setMulti([]);
      return v;
    });
  }, [sel, say]);

  /* ── 카드 만들기·지우기 ──────────────────────────────── */
  type Add = Parameters<typeof addReasonCards>[0] & object;
  const addCards = useCallback(async (cards: ReasonNode[], extra: { syllogism?: { id: string; majorId: string; minorId: string; conclusionId: string }; objection?: { objectionId: string; targetId: string } } = {}) => {
    setSt((p) => ({
      ...p,
      nodes: { ...p.nodes, ...Object.fromEntries(cards.map((c) => [c.id, c])) },
      syllogisms: extra.syllogism ? [...p.syllogisms, extra.syllogism] : p.syllogisms,
      objections: extra.objection ? [...p.objections, extra.objection] : p.objections,
    }));
    const payload: Add = {
      spaceId,
      nodes: cards.map((c) => ({ id: c.id, kind: c.kind, body: c.body, x: c.x, y: c.y, w: c.w, ...(c.feature ? { title: c.feature.title } : {}) })),
      ...extra,
    };
    return (await run(addReasonCards(payload))) !== undefined;
  }, [run, spaceId, setSt]);

  const startEdit = useCallback((id: string, field?: "body" | "title") => {
    const n = stRef.current.nodes[id];
    if (!n) return;
    setEditing({ id, field: field ?? (n.feature ? "title" : "body") });
  }, []);

  const addPremise = useCallback((kind: "major" | "minor") => {
    const v = viewRef.current;
    const card = newCard(kind, kind === "major" ? "새 대전제" : "새 소전제", (cvSize.w / 2 - v.x) / v.z, (cvSize.h / 2 - v.y) / v.z);
    setSel(card.id); setMulti([]);
    void addCards([card]);
    startEdit(card.id, "body");
  }, [addCards, cvSize, startEdit]);

  const askWhy = useCallback((id: string) => {
    const [a, b] = placeWhy(box(id), origin());
    const ma = newCard("major", "대전제: 일반적으로 참인 원칙", a[0], a[1]);
    const mi = newCard("minor", "소전제: 이 프로젝트에서 본 사실", b[0], b[1]);
    void addCards([ma, mi], { syllogism: { id: crypto.randomUUID(), majorId: ma.id, minorId: mi.id, conclusionId: id } });
    setSel(ma.id); setMulti([]);
    startEdit(ma.id, "body");
  }, [addCards, box, origin, startEdit]);

  const object = useCallback((id: string) => {
    const b = box(id);
    const card = newCard("objection", "반론: 이 카드가 틀릴 수 있는 이유", b.x + b.w + 170, b.y + b.h / 2 + 40);
    void addCards([card], { objection: { objectionId: card.id, targetId: id } });
    setSel(card.id); setMulti([]);
    startEdit(card.id, "body");
  }, [addCards, box, startEdit]);

  const conclude = useCallback(async (majorId: string, minorId: string, body: string, title: string) => {
    const [x, y] = placeConclusion(box(majorId), box(minorId), origin());
    const card = newCard("conclusion", body, x, y, title || undefined);
    const ok = await addCards([card], { syllogism: { id: crypto.randomUUID(), majorId, minorId, conclusionId: card.id } });
    setMulti([]); setLinkMode(false); setSel(card.id);
    if (ok) { say("결론을 만들었어요. 오른쪽에서 기능을 정리하세요"); requestAnimationFrame(() => centerOn(card.id)); }
  }, [addCards, box, centerOn, origin, say]);

  const remove = useCallback((id: string) => {
    const n = stRef.current.nodes[id];
    if (!n || n.kind === "goal") return;
    if (confirmDel !== id) { setConfirmDel(id); say("한 번 더 누르면 삭제해요. 되돌릴 수 없어요"); return; }
    setConfirmDel(null);
    setSt((p) => {
      const orphans = p.objections.filter((o) => o.targetId === id).map((o) => o.objectionId);
      const gone = new Set([id, ...orphans]);
      const nodes = { ...p.nodes };
      for (const g of gone) delete nodes[g];
      return {
        ...p, nodes,
        syllogisms: p.syllogisms.filter((x) => !gone.has(x.majorId) && !gone.has(x.minorId) && !gone.has(x.conclusionId)),
        objections: p.objections.filter((o) => !gone.has(o.objectionId) && !gone.has(o.targetId)),
      };
    });
    setSel(null);
    void run(deleteReasonNode({ spaceId, id }));
  }, [confirmDel, run, say, spaceId, setSt]);

  const toggleReject = useCallback((id: string) => {
    const n = stRef.current.nodes[id];
    if (!n || n.kind === "goal") return;
    patchNode(id, { rejected: !n.rejected });
    say(n.rejected ? "거부를 되돌렸어요" : "거부했어요. 그 위에 선 결론을 확인하세요");
    void run(setReasonRejected({ spaceId, id, rejected: !n.rejected }));
  }, [patchNode, run, say, spaceId]);

  /* ── 카드에서 바로 편집 ──────────────────────────────── */
  const commitEdit = useCallback((value: string, ok: boolean) => {
    const e = editing;
    setEditing(null);
    if (!e || !ok) return;
    const n = stRef.current.nodes[e.id];
    const v = value.replace(/\s+/g, " ").trim();
    if (!n || !v) return;
    if (e.field === "title" && n.feature) {
      if (v === n.feature.title) return;
      patchNode(e.id, { feature: { ...n.feature, title: v.slice(0, 80) } });
      saveFeature(e.id, 0);
    } else {
      if (v === n.body) return;
      patchNode(e.id, { body: v.slice(0, 300) });
      saveBody(e.id, 0);
    }
  }, [editing, patchNode, saveBody, saveFeature]);

  /* ── 포인터 ──────────────────────────────────────────── */
  const ptrs = useRef(new Map<number, { x: number; y: number }>());
  const mode = useRef<Mode>(null);
  const moved = useRef(false);
  // 캔버스가 포인터를 잡고 있어 브라우저의 dblclick은 카드에 오지 않는다. 두 번 누름을 직접 센다.
  const lastTap = useRef<{ id: string; at: number } | null>(null);
  const onDown = (e: RPointerEvent<HTMLDivElement>) => {
    const t = e.target as HTMLElement;
    if (t.closest(`.${s.ov}`) || t.closest("textarea,input")) return;
    ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptrs.current.size === 2) {
      const [a, b] = [...ptrs.current.values()];
      mode.current = { kind: "pinch", d: Math.hypot(a.x - b.x, a.y - b.y), z: viewRef.current.z };
      moved.current = true;
      return;
    }
    moved.current = false;
    const handle = t.closest<HTMLElement>(`.${s.rh}`), card = t.closest<HTMLElement>(`.${s.nd}`);
    if (handle && card?.dataset.k) {
      const id = card.dataset.k, b = box(id);
      mode.current = { kind: "size", id, cx: e.clientX, cy: e.clientY, w: b.w, h: b.h, before: snapshot([id]) };
    } else if (card?.dataset.k) {
      const id = card.dataset.k, n = st.nodes[id];
      const field = t.closest<HTMLElement>("[data-e]")?.dataset.e as "body" | "title" | undefined;
      mode.current = { kind: "node", id, cx: e.clientX, cy: e.clientY, x: n.x, y: n.y, shift: e.shiftKey, field, before: snapshot([id]) };
    } else {
      mode.current = { kind: "pan", cx: e.clientX, cy: e.clientY, x: view.x, y: view.y };
    }
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onMove = (e: RPointerEvent<HTMLDivElement>) => {
    if (!ptrs.current.has(e.pointerId)) return;
    ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const m = mode.current;
    if (!m) return;
    if (m.kind === "pinch") {
      if (ptrs.current.size !== 2) return;
      const [a, b] = [...ptrs.current.values()], r = e.currentTarget.getBoundingClientRect(), d = Math.hypot(a.x - b.x, a.y - b.y);
      zoomAt((a.x + b.x) / 2 - r.left, (a.y + b.y) / 2 - r.top, (m.z * d) / m.d / viewRef.current.z);
      return;
    }
    const dx = e.clientX - m.cx, dy = e.clientY - m.cy;
    if (!moved.current && Math.hypot(dx, dy) < 4) return;
    if (!moved.current) {
      moved.current = true;
      if (m.kind === "pan") setDragging("pan");
      if (m.kind === "node") { setDragging("node"); if (m.id !== sel && !multi.length) setSel(m.id); }
    }
    const sn = (v: number) => (e.altKey ? Math.round(v) : snap(v));
    if (m.kind === "pan") setView((v) => ({ ...v, x: m.x + dx, y: m.y + dy }));
    else if (m.kind === "node") patchNode(m.id, { x: sn(m.x + dx / view.z), y: sn(m.y + dy / view.z) });
    else if (m.kind === "size") patchNode(m.id, { w: clampW(sn(m.w + dx / view.z)), h: clampH(Math.max(56, sn(m.h + dy / view.z))) });
  };
  const onUp = (e: RPointerEvent<HTMLDivElement>) => {
    ptrs.current.delete(e.pointerId);
    const m = mode.current;
    if (m?.kind === "pinch") { if (!ptrs.current.size) mode.current = null; return; }
    mode.current = null;
    setDragging(null);
    if (!m) return;
    if (e.type === "pointerup" && !moved.current) {
      if (m.kind === "node") {
        const now = performance.now(), prev = lastTap.current;
        lastTap.current = { id: m.id, at: now };
        if (prev?.id === m.id && now - prev.at < 380 && !linkMode && !m.shift) { lastTap.current = null; startEdit(m.id, m.field); return; }
        pick(m.id, m.shift || linkMode);
      }
      else if (m.kind === "pan") clearSel();
      return;
    }
    if (moved.current && (m.kind === "node" || m.kind === "size")) {
      remember(m.before);
      sendMoves(snapshot([m.id]));
    }
  };
  useEffect(() => {
    const cv = cvRef.current;
    if (!cv) return;
    const onWheel = (e: WheelEvent) => {
      if ((e.target as HTMLElement).closest(`.${s.ov}`)) return;
      const r = cv.getBoundingClientRect();
      if (e.ctrlKey || e.metaKey) { e.preventDefault(); zoomAt(e.clientX - r.left, e.clientY - r.top, Math.min(1.25, Math.max(0.8, Math.exp(-e.deltaY * 0.004)))); return; }
      // 문서 안에서는 휠이 페이지를 내린다. 전체 화면에서만 캔버스를 민다 — 피그마와 같은 손놀림.
      if (full) { e.preventDefault(); setView((v) => ({ ...v, x: v.x - e.deltaX, y: v.y - e.deltaY })); }
    };
    // 탭으로 카드에 초점이 가면 브라우저가 캔버스를 스크롤한다. 보이지 않게 밀린 화면을 되돌린다.
    const onScroll = () => { cv.scrollTop = 0; cv.scrollLeft = 0; };
    cv.addEventListener("wheel", onWheel, { passive: false });
    cv.addEventListener("scroll", onScroll);
    return () => { cv.removeEventListener("wheel", onWheel); cv.removeEventListener("scroll", onScroll); };
  }, [full, zoomAt]);

  /* ── 정돈 ────────────────────────────────────────────── */
  const tidy = useCallback(() => {
    const ids = Object.keys(stRef.current.nodes);
    const boxes = new Map(ids.map((id) => [id, box(id)]));
    const target = tidyLayout(web, boxes);
    const before = snapshot(ids);
    const from = new Map(before.map((m) => [m.id, m]));
    const t0 = performance.now(), dur = reduced() ? 0 : 420;
    const step = (now: number) => {
      const p = dur ? Math.min(1, (now - t0) / dur) : 1, e = 1 - (1 - p) ** 3;
      setSt((prev) => {
        const nodes = { ...prev.nodes };
        for (const [id, to] of target) {
          const f = from.get(id);
          if (!f || !nodes[id]) continue;
          nodes[id] = { ...nodes[id], x: Math.round(f.x + (to.x - f.x) * e), y: Math.round(f.y + (to.y - f.y) * e) };
        }
        return { ...prev, nodes };
      });
      if (p < 1) requestAnimationFrame(step);
      else {
        remember(before);
        sendMoves(before.map((m) => ({ ...m, ...(target.get(m.id) ?? {}) })));
        requestAnimationFrame(() => fit());
      }
    };
    requestAnimationFrame(step);
  }, [box, fit, remember, sendMoves, snapshot, web, setSt]);

  /* ── 키보드: 캔버스에 있을 때나 전체 화면일 때만 ─────────── */
  const active = useRef(false);
  useEffect(() => {
    const onDocDown = (e: PointerEvent) => { active.current = !!cvRef.current?.closest(`.${s.page}`)?.contains(e.target as Node); };
    const onKey = (e: KeyboardEvent) => {
      if (!active.current && !full) return;
      const t = e.target as HTMLElement;
      if (t.closest("input,textarea,select,[contenteditable]")) return;
      const k = e.key, mod = e.ctrlKey || e.metaKey, cv = cvRef.current;
      if (mod && k.toLowerCase() === "z") { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
      if (mod && k.toLowerCase() === "y") { e.preventDefault(); redo(); return; }
      if (mod || e.altKey) return;
      if (k === "Escape") {
        if (keysOpen) setKeysOpen(false); else if (sel || multi.length || linkMode) clearSel(); else if (full) setFull(false);
        return;
      }
      if (!cv) return;
      if (k === "+" || k === "=") { zoomAt(cvSize.w / 2, cvSize.h / 2, 1.25); return; }
      if (k === "-" || k === "_") { zoomAt(cvSize.w / 2, cvSize.h / 2, 0.8); return; }
      if (k === "!" || (e.shiftKey && e.code === "Digit1")) { fit(); return; }
      if (k === "f" || k === "F") { setFull((v) => !v); return; }
      if (k === "l" || k === "L") { toggleLink(); return; }
      if (k === "?") { setKeysOpen((v) => !v); return; }
      if (!sel || !st.nodes[sel]) return;
      if (k === "Delete" || k === "Backspace") { e.preventDefault(); remove(sel); return; }
      if (k === "Enter" && t.dataset.k === sel) { e.preventDefault(); startEdit(sel); return; }
      const dir = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, [number, number]>)[k];
      if (dir) {
        e.preventDefault();
        const before = snapshot([sel]), d = e.shiftKey ? 40 : 8, n = st.nodes[sel];
        const after = [{ ...before[0], x: n.x + dir[0] * d, y: n.y + dir[1] * d }];
        remember(before);
        applyMoves(after);
      }
    };
    document.addEventListener("pointerdown", onDocDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("pointerdown", onDocDown); document.removeEventListener("keydown", onKey); };
  }, [applyMoves, clearSel, cvSize, fit, full, keysOpen, linkMode, multi.length, redo, remember, remove, sel, snapshot, st.nodes, startEdit, toggleLink, undo, zoomAt]);

  // 전체 화면에서는 뒤 문서가 따라 스크롤되지 않게 잠근다.
  useEffect(() => {
    if (!full) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    requestAnimationFrame(() => fit());
    return () => { document.body.style.overflow = prev; };
    // fit은 전환 순간 한 번만 — 의존성에 넣으면 카드를 옮길 때마다 화면이 튄다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [full]);

  /* ── 미니맵 ──────────────────────────────────────────── */
  const MM = { w: 200, h: 132 };
  const mini = useMemo(() => {
    if (!cvSize.w) return null;
    let [x0, y0, x1, y1] = bounds();
    const vw = [-view.x / view.z, -view.y / view.z, (cvSize.w - view.x) / view.z, (cvSize.h - view.y) / view.z];
    x0 = Math.min(x0, vw[0]) - 60; y0 = Math.min(y0, vw[1]) - 60; x1 = Math.max(x1, vw[2]) + 60; y1 = Math.max(y1, vw[3]) + 60;
    const k = Math.min(MM.w / (x1 - x0), MM.h / (y1 - y0)), ox = (MM.w - (x1 - x0) * k) / 2 - x0 * k, oy = (MM.h - (y1 - y0) * k) / 2 - y0 * k;
    return { k, ox, oy, vw };
  }, [bounds, view, cvSize, MM.w, MM.h]);
  const mmDrag = useRef(false);
  const mmGo = (e: RPointerEvent<HTMLDivElement>) => {
    if (!mini) return;
    const r = e.currentTarget.getBoundingClientRect(), sx = r.width / MM.w;
    const wx = ((e.clientX - r.left) / sx - mini.ox) / mini.k, wy = ((e.clientY - r.top) / sx - mini.oy) / mini.k;
    setView((v) => ({ ...v, x: cvSize.w / 2 - wx * v.z, y: cvSize.h / 2 - wy * v.z }));
  };

  /* ── 떠 있는 카드 메뉴 자리 ─────────────────────────────── */
  const selNode = sel ? st.nodes[sel] : null;
  let floatPos: CSSProperties | null = null;
  if (selNode && !multi.length && !editing && !dragging) {
    const b = box(selNode.id);
    let y = b.y * view.z + view.y - 14;
    if (y - 44 < barH + 8) y = (b.y + b.h) * view.z + view.y + 14 + 44;
    const x = Math.max(150, Math.min(cvSize.w - 150, (b.x + b.w / 2) * view.z + view.x));
    floatPos = { left: x, top: y };
  }

  /* ── 패널에 넘길 동작 ─────────────────────────────────── */
  const api: PanelApi = {
    spaceId, state: st, web, flags, sel, multi, confirmDel,
    go: (id) => { if (!stRef.current.nodes[id]) return; setMulti([]); setSel(id); centerOn(id); },
    setBody: (id, body) => { patchNode(id, { body }); saveBody(id); },
    setFeature: (id, patch, delay) => {
      const n = stRef.current.nodes[id];
      if (!n?.feature) return;
      const feature = { ...n.feature, ...patch };
      patchNode(id, { feature });
      saveFeature(id, delay);
    },
    // 이름을 다 적은 뒤에 한 번만 더한다. 글자마다 더하면 "노", "노트" 같은 빈 칸이 줄줄이 생긴다.
    addPage: (page) => {
      const name = page.trim();
      if (name) setSt((p) => (p.pages.includes(name) ? p : { ...p, pages: [...p.pages, name].sort((a, b) => a.localeCompare(b, "ko")) }));
    },
    patchNode,
    run,
    say,
    reload,
    askWhy, object, remove, toggleReject, conclude,
    swap: () => setMulti((m) => [...m].reverse()),
    cancelLink: () => { setMulti([]); setLinkMode(false); },
  };

  const counts = { all: Object.keys(st.nodes).length };
  const hasFeatures = Object.values(st.nodes).some((n) => n.feature);
  const hint = linkMode ? "전제로 쓸 카드를 누르세요 · Esc로 취소" : "빈 곳 끌기 이동 · Ctrl+휠 확대 · 더블클릭 편집 · Shift+클릭 두 전제 · ? 단축키";

  return (
    <div className={cn(s.page, full && s.full)}>
      <header className={s.head}>
        <Link href={`/s/${spaceId}`} className={s.back}>← {spaceName}</Link>
        <h1>기획 거미줄</h1>
        <span className={cn(s.tiny, s.mobileHide)}>카드 {counts.all} · 삼단논법 {st.syllogisms.length}</span>
        <span className={s.status} data-state={saving} role="status">{saving === "saving" ? "저장 중…" : saving === "error" ? "저장 실패 · 다시 불러왔어요" : "자동 저장됨"}</span>
      </header>

      <div className={s.work}>
        <div ref={cvRef} className={cn(s.cv, dragging === "pan" && s.grabbing, linkMode && s.linking)} tabIndex={-1}
          onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} aria-label="기획 거미줄 캔버스">
          <div className={s.world} style={{ transform: `translate(${view.x}px,${view.y}px) scale(${view.z})` }}>
            <Edges state={st} box={box} related={related} flags={flags} />
            {Object.values(st.nodes).map((n) => (
              <Card key={n.id} node={n} flags={flags.get(n.id) ?? []} register={register}
                on={n.id === sel && !multi.length} pickIndex={multi.indexOf(n.id)}
                dim={hitSet ? !hitSet.has(n.id) : !!(related && !related.has(n.id))} hit={!!hitSet?.has(n.id)}
                editing={editing?.id === n.id ? editing.field : null} onCommit={commitEdit}
                onKeyPick={(add) => pick(n.id, add || linkMode)} />
            ))}
          </div>

          <div ref={barRef} className={cn(s.ov, s.bar)}>
            <div className={s.grp}>
              <button type="button" className={s.mobileHide} aria-label="축소" onClick={() => zoomAt(cvSize.w / 2, cvSize.h / 2, 0.8)}>−</button>
              <span>{Math.round(view.z * 100)}%</span>
              <button type="button" className={s.mobileHide} aria-label="확대" onClick={() => zoomAt(cvSize.w / 2, cvSize.h / 2, 1.25)}>+</button>
              <button type="button" title="전체 보기 (Shift+1)" onClick={fit}>맞춤</button>
            </div>
            <div className={s.grp}>
              <button type="button" aria-pressed={linkMode} title="두 전제 고르기 (L)" onClick={() => toggleLink()}>그래서? 잇기</button>
              <button type="button" onClick={() => addPremise("major")}>+ 대전제</button>
              <button type="button" onClick={() => addPremise("minor")}>+ 소전제</button>
              <button type="button" className={s.mobileHide} title="깊이에 따라 동심원으로 다시 놓기" onClick={tidy}>정돈</button>
            </div>
            <div className={cn(s.grp, s.mobileHide)}>
              <button type="button" aria-label="배치 되돌리기" title="배치 되돌리기 (Ctrl+Z)" disabled={!hist.past} onClick={undo}>
                <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M5 3 2 6l3 3" /><path d="M2 6h7.5a4 4 0 0 1 0 8H7" /></svg>
              </button>
              <button type="button" aria-label="배치 다시 실행" title="배치 다시 실행 (Ctrl+Shift+Z)" disabled={!hist.future} onClick={redo}>
                <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="m11 3 3 3-3 3" /><path d="M14 6H6.5a4 4 0 0 0 0 8H9" /></svg>
              </button>
            </div>
            <div className={cn(s.grp, s.push)}>
              <input type="text" className={s.mobileHide} placeholder="카드 찾기" aria-label="카드 찾기" value={query}
                onChange={(e) => { setQuery(e.target.value); hitIdx.current = 0; }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") { if (hits?.length) { const id = hits[hitIdx.current++ % hits.length]; setSel(id); setMulti([]); centerOn(id); } else say("맞는 카드가 없어요"); }
                  if (e.key === "Escape") { setQuery(""); cvRef.current?.focus(); }
                }} />
              <button type="button" className={s.mobileHide} aria-label="단축키" aria-expanded={keysOpen} onClick={() => setKeysOpen((v) => !v)}>?</button>
              {hasFeatures && <button type="button" className={s.mobileOnly} aria-pressed={boardOpen} onClick={() => setBoardOpen((v) => !v)}>기능 보드</button>}
              <button type="button" aria-pressed={full} onClick={() => setFull((v) => !v)}>{full ? "나가기" : "전체 화면"}</button>
            </div>
          </div>

          {keysOpen && (
            <div className={cn(s.ov, s.keys)} role="dialog" aria-label="단축키">
              {[["이동", "빈 곳 끌기 · 전체 화면에서 휠"], ["확대·축소", "Ctrl+휠 · + −"], ["전체 보기", "Shift+1"], ["카드에서 바로 편집", "더블클릭 · Enter"],
                ["두 전제 고르기", "Shift+클릭 · L"], ["살짝 옮기기", "화살표 · Shift로 크게"], ["삭제", "Delete 두 번"], ["배치 되돌리기", "Ctrl+Z · Ctrl+Shift+Z"], ["선택 풀기·나가기", "Esc"]]
                .map(([a, b]) => <div key={a}><span>{a}</span><kbd>{b}</kbd></div>)}
            </div>
          )}

          {floatPos && selNode && (
            <div className={cn(s.ov, s.grp, s.float)} style={floatPos}>
              <button type="button" onClick={() => startEdit(selNode.id)}>편집</button>
              {selNode.kind === "conclusion" && <button type="button" onClick={() => askWhy(selNode.id)}>왜?</button>}
              {canBePremise(selNode.kind) && <button type="button" onClick={() => toggleLink(true)}>그래서?</button>}
              {selNode.kind !== "goal" && selNode.kind !== "objection" && <button type="button" onClick={() => object(selNode.id)}>그런데?</button>}
              {selNode.kind !== "goal" && <button type="button" onClick={() => remove(selNode.id)}>{confirmDel === selNode.id ? "정말 삭제" : "삭제"}</button>}
            </div>
          )}

          {mini && (
            <div className={cn(s.ov, s.mm)} aria-label="미니맵" role="img"
              onPointerDown={(e) => { mmDrag.current = true; e.currentTarget.setPointerCapture(e.pointerId); mmGo(e); }}
              onPointerMove={(e) => { if (mmDrag.current) mmGo(e); }}
              onPointerUp={() => { mmDrag.current = false; }} onPointerCancel={() => { mmDrag.current = false; }}>
              <svg viewBox={`0 0 ${MM.w} ${MM.h}`}>
                {Object.values(st.nodes).map((n) => {
                  const b = box(n.id);
                  return <rect key={n.id} x={b.x * mini.k + mini.ox} y={b.y * mini.k + mini.oy} width={Math.max(3, b.w * mini.k)} height={Math.max(2, b.h * mini.k)} rx={2}
                    fill={KIND_COLOR[n.kind]} opacity={n.id === sel || multi.includes(n.id) ? 1 : 0.45} />;
                })}
                <rect x={mini.vw[0] * mini.k + mini.ox} y={mini.vw[1] * mini.k + mini.oy} width={(mini.vw[2] - mini.vw[0]) * mini.k} height={(mini.vw[3] - mini.vw[1]) * mini.k}
                  rx={3} fill="color-mix(in srgb, var(--accent) 10%, transparent)" stroke="var(--accent)" strokeWidth={1.5} />
              </svg>
            </div>
          )}

          <div className={cn(s.ov, s.hint)}><span>{hint}</span></div>
          <div className={cn(s.ov, s.toast, toast && s.show)} role="status">
            {toast?.msg}{toast?.href && <Link href={toast.href}>{toast.linkLabel ?? "열기"}</Link>}
          </div>
        </div>
        <Divider />
        {/* 작은 화면에서는 아래에서 올라오는 시트다. 카드를 고르면 더 높이 펼친다. */}
        <aside ref={sideRef} className={s.side} aria-live="polite" data-open={!!sel || multi.length > 0}>
          <span className={s.handle} aria-hidden="true" />
          <ReasonPanel api={api} />
        </aside>
      </div>

      <div className={cn(s.boardWrap, boardOpen && s.boardOpen)}>
      <FeatureBoard state={st} flags={flags} sel={sel}
        onPick={(id) => { api.go(id); setBoardOpen(false); }}
        onMovePage={(id, page) => { api.setFeature(id, { page }, 0); say(`“${nodeTitle(st.nodes[id])}”을(를) ${page || "화면 없음"}으로 옮겼어요`); }} />
      </div>
    </div>
  );
}

/** 패널 폭 끌기. 캔버스와 패널 사이 경계선. */
function Divider() {
  const drag = useRef<{ x: number; w: number } | null>(null);
  const [act, setAct] = useState(false);
  return (
    <div className={cn(s.dv, act && s.act)} role="separator" aria-orientation="vertical" aria-label="패널 폭 조절"
      onPointerDown={(e) => {
        const work = e.currentTarget.parentElement!, side = work.querySelector("aside")!;
        drag.current = { x: e.clientX, w: side.offsetWidth };
        setAct(true);
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (!drag.current) return;
        e.currentTarget.parentElement!.style.setProperty("--pw", `${Math.max(300, Math.min(640, drag.current.w - (e.clientX - drag.current.x)))}px`);
      }}
      onPointerUp={() => { drag.current = null; setAct(false); }}
      onPointerCancel={() => { drag.current = null; setAct(false); }} />
  );
}

type CardProps = {
  node: ReasonNode; flags: Flag[]; on: boolean; pickIndex: number; dim: boolean; hit: boolean; editing: "body" | "title" | null;
  register: (id: string, el: HTMLDivElement | null) => void;
  onCommit: (value: string, ok: boolean) => void; onKeyPick: (add: boolean) => void;
};
const Card = memo(function Card({ node: n, flags, on, pickIndex, dim, hit, editing, register, onCommit, onKeyPick }: CardProps) {
  const f = n.feature;
  const met = f?.criteria.filter((c) => c.met).length ?? 0, total = f?.criteria.length ?? 0;
  const shown = flags.filter((x) => x !== "tidied");
  const ref = useCallback((el: HTMLDivElement | null) => { register(n.id, el); }, [n.id, register]);
  return (
    <div ref={ref} data-k={n.id} role="button" tabIndex={0} aria-label={`${KIND_LABEL[n.kind]}: ${nodeTitle(n)}`}
      className={cn(s.nd, s[n.kind], n.rejected && s.rejected, f?.status === "tidied" && s.tidy, flags.includes("shaky") && s.shaky,
        on && s.on, pickIndex >= 0 && s.picked, dim && s.dim, hit && s.hit)}
      style={{ left: n.x, top: n.y, width: n.w, minHeight: n.h ?? undefined }}
      onKeyDown={(e) => { if (!editing && (e.key === " " || (e.key === "Enter" && !on))) { e.preventDefault(); e.stopPropagation(); onKeyPick(e.shiftKey); } }}>
      <div className={s.nh}><i className={s.dot} style={{ background: KIND_COLOR[n.kind] }} />{KIND_LABEL[n.kind]}
        {shown.map((x) => <span key={x} className={s.b} data-tone={FLAG_TONE[x]}>{FLAG_LABEL[x]}</span>)}</div>
      {f && (editing === "title"
        ? <InlineEdit value={f.title} max={80} onCommit={onCommit} />
        : <div className={s.ft} data-e="title">{f.title || "이름 없는 기능"}</div>)}
      {editing === "body" ? <InlineEdit value={n.body} max={300} onCommit={onCommit} /> : <div className={s.tx} data-e="body">{n.body}</div>}
      {f && (
        <div className={s.meta}>
          {f.page && <span className={s.b} data-tone="accent">{f.page}</span>}
          <span className={s.b}>{PRIORITY_LABEL[f.priority]}</span>
          {f.status === "tidied" && <span className={s.b} data-tone="ok">정리됨</span>}
          {f.issues.total > 0 && <span className={s.b}>이슈 {f.issues.closed}/{f.issues.total}</span>}
          {total > 0 && <span className={s.meter} title={`완료 기준 ${met}/${total}`}><i style={{ width: `${Math.round((met / total) * 100)}%` }} /></span>}
        </div>
      )}
      {pickIndex >= 0 && <span className={s.tag}>{pickIndex + 1} {pickIndex ? "소전제" : "대전제"}</span>}
      <span className={s.rh} aria-hidden="true" />
    </div>
  );
});

/** 카드 안 편집 칸. Enter 저장, Shift+Enter 줄바꿈 없이 무시, Esc 취소, 밖을 누르면 저장. */
function InlineEdit({ value, max, onCommit }: { value: string; max: number; onCommit: (v: string, ok: boolean) => void }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const done = useRef(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.focus({ preventScroll: true });
    el.select();
    el.style.height = `${el.scrollHeight}px`;
  }, []);
  const finish = (ok: boolean) => { if (done.current) return; done.current = true; onCommit(ref.current?.value ?? value, ok); };
  return (
    <textarea ref={ref} className={s.inline} defaultValue={value} maxLength={max} rows={1} aria-label="카드 문장 편집"
      onInput={(e) => { const el = e.currentTarget; el.style.height = "auto"; el.style.height = `${el.scrollHeight}px`; }}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); finish(true); }
        if (e.key === "Escape") { e.preventDefault(); finish(false); }
      }}
      onBlur={() => finish(true)} />
  );
}

/** 선과 합류점(∴). 삼단논법 한 행이 합류점 하나다. */
function Edges({ state, box, related, flags }: { state: State; box: (id: string) => Box; related: Set<string> | null; flags: Map<string, Flag[]> }) {
  const R = related;
  const marker = (id: string, color: string) => (
    <marker id={id} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse"><path d="M1 1L9 5L1 9z" fill={color} /></marker>
  );
  const seg = (key: string, a: [number, number], b: [number, number], color: string, w: number, dash: string, op: number, mark?: string) => (
    <path key={key} d={`M${a[0]} ${a[1]}L${b[0]} ${b[1]}`} stroke={color} strokeWidth={w} fill="none" strokeLinecap="round" strokeDasharray={dash || undefined} opacity={op} markerEnd={mark ? `url(#${mark})` : undefined} />
  );
  const out: React.ReactNode[] = [];
  const goal = Object.values(state.nodes).find((n) => n.kind === "goal");
  if (goal) {
    const g = box(goal.id), gc = center(g);
    for (const n of Object.values(state.nodes)) {
      if (n.kind !== "major") continue;
      const b = box(n.id), on = !R || (R.has(goal.id) && R.has(n.id));
      out.push(seg(`g${n.id}`, rim(g, ...center(b), 4), rim(b, ...gc, 4), "var(--ink-3)", 1.4, "2 6", on ? 0.7 : 0.15));
    }
  }
  for (const y of state.syllogisms) {
    if (!state.nodes[y.majorId] || !state.nodes[y.minorId] || !state.nodes[y.conclusionId]) continue;
    const A = box(y.majorId), B = box(y.minorId), C = box(y.conclusionId), J = junction(A, B, C);
    const on = !R || (R.has(y.majorId) && R.has(y.minorId) && R.has(y.conclusionId)), hi = !!R && on;
    const broken = [y.majorId, y.minorId].some((p) => state.nodes[p].rejected || flags.get(p)?.includes("shaky"));
    const color = broken ? "var(--warn)" : hi ? "var(--accent)" : "var(--ink-3)", op = on ? (hi || broken ? 1 : 0.55) : 0.15, w = hi ? 2.6 : 1.8, dash = broken ? "6 5" : "";
    out.push(seg(`a${y.id}`, rim(A, J[0], J[1], 5), J, color, w, dash, op), seg(`b${y.id}`, rim(B, J[0], J[1], 5), J, color, w, dash, op),
      seg(`c${y.id}`, J, rim(C, J[0], J[1], 7), color, w, dash, op, broken ? "rw" : hi ? "ra" : "rg"));
    out.push(<g key={`j${y.id}`} opacity={on ? 1 : 0.25}><circle cx={J[0]} cy={J[1]} r={12} fill="var(--surface)" stroke={color} strokeWidth={hi ? 2.4 : 1.6} />
      <text x={J[0]} y={J[1] + 5} textAnchor="middle" fill={color}>∴</text></g>);
  }
  for (const o of state.objections) {
    if (!state.nodes[o.objectionId] || !state.nodes[o.targetId]) continue;
    const A = box(o.objectionId), B = box(o.targetId), on = !R || (R.has(o.objectionId) && R.has(o.targetId));
    out.push(seg(`o${o.objectionId}`, rim(A, ...center(B), 5), rim(B, ...center(A), 7), "var(--danger)", 2, "6 5", on ? 1 : 0.15, "rd"));
  }
  return (
    <svg className={s.edges} width={1} height={1} aria-hidden="true">
      <defs>{marker("ra", "var(--accent)")}{marker("rg", "var(--ink-3)")}{marker("rw", "var(--warn)")}{marker("rd", "var(--danger)")}</defs>
      {out}
    </svg>
  );
}

