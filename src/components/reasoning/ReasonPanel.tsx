"use client";

/**
 * 거미줄 오른쪽 패널. 고른 것에 따라 내용이 바뀐다.
 * - 아무것도 안 고름: 전체 현황과 "다시 볼 곳" 목록
 * - 전제 둘을 고름: 결론 만들기(또는 이미 있는 결론에 잇기)
 * - 카드 하나: 문장·근거·출처, 결론이면 기능 정리(화면·우선순위·범위·완료 기준·이슈)
 */
import { useEffect, useId, useState, type ComponentProps } from "react";
import {
  addReasonCriterion, deleteReasonCriterion, issueFromConclusion, linkReasonSource, linkSyllogism, listReasonSourceCandidates,
  removeSyllogism, unlinkReasonSource, updateReasonCriterion, type ReasonFeature, type ReasonNode,
} from "@/lib/actions/reasoning";
import { FLAG_LABEL, KIND_LABEL, reviewList, wouldCycle, type Flag, type Web } from "@/lib/reasoning";
import { FLAG_TONE, KIND_COLOR, PRIORITY_LABEL, SOURCE_LABEL, nodeTitle, type State } from "./model";
import s from "./ReasonWeb.module.css";

type Res<T> = Promise<{ ok: true; data: T } | { ok: false; error: string }>;
export type PanelApi = {
  spaceId: string; state: State; web: Web; flags: Map<string, Flag[]>; sel: string | null; multi: string[]; confirmDel: string | null;
  go: (id: string) => void;
  setBody: (id: string, body: string) => void;
  setFeature: (id: string, patch: Partial<ReasonFeature>, delay?: number) => void;
  addPage: (page: string) => void;
  /** 서버 답을 기다린 뒤에는 함수로 넘긴다. 기다리는 동안 친 글을 옛 값으로 덮지 않게. */
  patchNode: (id: string, patch: Partial<ReasonNode> | ((node: ReasonNode) => Partial<ReasonNode>)) => void;
  run: <T>(p: Res<T>) => Promise<T | undefined>;
  say: (msg: string, extra?: { href?: string; linkLabel?: string }) => void;
  reload: () => Promise<void>;
  askWhy: (id: string) => void; object: (id: string) => void; remove: (id: string) => void; toggleReject: (id: string) => void;
  conclude: (majorId: string, minorId: string, body: string, title: string) => Promise<void>;
  swap: () => void; cancelLink: () => void;
};

/**
 * 적는 동안은 내 글을 보여 주고, 카드에서 고치거나 다시 불러와 값이 바뀌면 그 값을 따라간다.
 * 예전에는 처음 값에 머물러 있어서, 패널에 한 글자만 쳐도 카드에서 고친 문장이 옛 문장으로 덮였다.
 * 비울 수 없는 칸(keep)은 비운 채 떠나면 원래 값으로 돌아온다.
 */
function useDraft(value: string, send: (text: string) => void, keep: boolean) {
  const [text, setText] = useState(value);
  const [seen, setSeen] = useState(value);
  const [origin, setOrigin] = useState(value);
  if (seen !== value) {
    setSeen(value); setText(value);
    // 내가 친 글이 아니라 동료의 글이 들어온 것이다. 되돌릴 때 동료 글을 지우지 않게 기준을 옮긴다.
    if (value !== text) setOrigin(value);
  }
  return {
    value: text,
    onChange: (e: { target: { value: string } }) => { setText(e.target.value); if (!keep || e.target.value.trim()) send(e.target.value); },
    onFocus: () => setOrigin(value),
    // 한 글자씩 지우면 마지막 한 글자까지 저장돼 있다. 비운 채 떠나면 고치기 전 문장으로 되돌린다.
    onBlur: () => { if (keep && !text.trim()) { setText(origin); if (origin !== value) send(origin); } },
  };
}
function DraftArea({ value, onSend, keep = false, ...rest }: { value: string; onSend: (text: string) => void; keep?: boolean } & Omit<ComponentProps<"textarea">, "value" | "onChange" | "onBlur">) {
  return <textarea className={s.field} {...rest} {...useDraft(value, onSend, keep)} />;
}
function DraftInput({ value, onSend, keep = false, onLeave, ...rest }: { value: string; onSend: (text: string) => void; keep?: boolean; onLeave?: (text: string) => void } & Omit<ComponentProps<"input">, "value" | "onChange" | "onBlur">) {
  const draft = useDraft(value, onSend, keep);
  return <input className={s.field} {...rest} {...draft} onBlur={() => { draft.onBlur(); onLeave?.(draft.value); }} />;
}

export function ReasonPanel({ api }: { api: PanelApi }) {
  const { state, multi, sel } = api;
  if (multi.length === 2 && state.nodes[multi[0]] && state.nodes[multi[1]]) return <Conclude api={api} key={multi.join()} />;
  if (multi.length === 1) {
    return (
      <>
        <div className={s.ph}><span className={s.chip}>그래서?</span></div>
        <h2>두 번째 전제를 고르세요</h2>
        <p className={s.tiny}>대전제(일반 원칙)와 소전제(이 프로젝트의 사실)를 하나씩 고르면 결론을 만들 수 있어요. 고른 순서는 나중에 바꿀 수 있어요.</p>
        <div className={s.btns}><button type="button" className={s.btn} onClick={api.cancelLink}>취소</button></div>
      </>
    );
  }
  const n = sel ? state.nodes[sel] : null;
  if (n) return <NodePanel api={api} node={n} key={n.id} />;
  return <Overview api={api} />;
}

function Overview({ api }: { api: PanelApi }) {
  const { state, web } = api;
  const nodes = Object.values(state.nodes);
  const features = nodes.filter((n) => n.feature);
  const tidied = features.filter((n) => n.feature!.status === "tidied").length;
  const review = reviewList(web);
  const premises = nodes.filter((n) => n.kind === "major" || n.kind === "minor").length;
  return (
    <>
      <div className={s.ph}><span className={s.chip}>전체</span></div>
      <h2>필요한 기능을 논리로 찾아요</h2>
      <p className={s.tiny}>대전제(일반 원칙) + 소전제(이 프로젝트의 사실) → 결론(필요한 기능). 결론은 다시 다음 추론의 전제가 될 수 있어요.</p>
      <div className={s.stats}>
        <div><b>{premises}</b><span>전제</span></div>
        <div><b>{state.syllogisms.length}</b><span>삼단논법</span></div>
        <div><b>{features.length}</b><span>기능(결론)</span></div>
        <div><b>{tidied}</b><span>정리된 기능</span></div>
      </div>
      <div className={s.sec}>
        <b>다시 볼 곳 {review.length ? `· ${review.length}` : ""}</b>
        {review.length ? (
          <ul className={s.chk}>
            {review.slice(0, 30).map((r) => (
              <li key={`${r.id}${r.flag}`}>
                <button type="button" onClick={() => api.go(r.id)}>
                  <span className={s.b} data-tone={FLAG_TONE[r.flag]}>{FLAG_LABEL[r.flag]}</span>
                  <span>{nodeTitle(state.nodes[r.id])}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : <p className={s.tiny}>근거가 빈 결론이나 거부된 전제가 없어요.</p>}
      </div>
      <div className={s.sec}>
        <b>시작하는 법</b>
        <p className={s.tiny}>1. 위 「+ 대전제」 「+ 소전제」로 카드를 만들어요. 2. 「그래서? 잇기」를 누르고 두 카드를 고르면 결론(기능)이 생겨요. 3. 결론을 눌러 화면·범위·완료 기준을 정리하고 이슈로 넘겨요.</p>
      </div>
    </>
  );
}

function Conclude({ api }: { api: PanelApi }) {
  const [majorId, minorId] = api.multi;
  const ma = api.state.nodes[majorId], mi = api.state.nodes[minorId];
  const [body, setBody] = useState("");
  const [title, setTitle] = useState("");
  const [target, setTarget] = useState("new");
  const [busy, setBusy] = useState(false);
  const titleId = useId(), bodyId = useId(), targetId = useId();
  const conclusions = Object.values(api.state.nodes).filter((n) => n.kind === "conclusion" && n.id !== majorId && n.id !== minorId
    && !wouldCycle(api.web, majorId, minorId, n.id)
    && !api.state.syllogisms.some((y) => y.majorId === majorId && y.minorId === minorId && y.conclusionId === n.id));
  const submit = async () => {
    if (busy) return;
    setBusy(true);
    try {
      if (target === "new") {
        if (!body.trim()) { api.say("결론 문장을 적어 주세요"); return; }
        await api.conclude(majorId, minorId, body.trim().slice(0, 300), title.trim().slice(0, 80));
      } else {
        const r = await api.run(linkSyllogism({ spaceId: api.spaceId, nodes: [], syllogism: { id: crypto.randomUUID(), majorId, minorId, conclusionId: target } }));
        if (r !== undefined) { await api.reload(); api.cancelLink(); api.go(target); api.say("결론에 근거를 하나 더 이었어요"); }
      }
    } finally { setBusy(false); }
  };
  return (
    <>
      <div className={s.ph}><span className={s.chip}>그래서?</span><button type="button" className={s.btn} onClick={api.swap}>순서 바꾸기</button></div>
      <h2>두 전제에서 무엇이 따라 나오나요?</h2>
      <div className={s.syl}>
        <button type="button" onClick={() => api.go(majorId)}><span>대전제</span><span>{nodeTitle(ma)}</span></button>
        <button type="button" onClick={() => api.go(minorId)}><span>소전제</span><span>{nodeTitle(mi)}</span></button>
        <button type="button" className={s.c} disabled><span>∴ 결론</span><span>{target === "new" ? (body || "아래에 적어 주세요") : nodeTitle(api.state.nodes[target])}</span></button>
      </div>
      {conclusions.length > 0 && (
        <label className={s.lab} htmlFor={targetId}>어디로 이을까요?
          <select id={targetId} className={s.field} value={target} onChange={(e) => setTarget(e.target.value)}>
            <option value="new">새 결론 만들기</option>
            {conclusions.map((c) => <option key={c.id} value={c.id}>이미 있는 결론: {nodeTitle(c)}</option>)}
          </select>
        </label>
      )}
      {target === "new" && (
        <>
          <label className={s.lab} htmlFor={bodyId}>결론 · 그래서 필요한 것
            <textarea id={bodyId} className={s.field} maxLength={300} value={body} autoFocus placeholder="예: 회의 중에 결정을 바로 할 일로 바꾸는 기능이 필요하다"
              onChange={(e) => setBody(e.target.value)} />
          </label>
          <label className={s.lab} htmlFor={titleId}>기능 이름 <span className={s.tiny}>비우면 결론 앞부분을 써요</span>
            <input id={titleId} className={s.field} maxLength={80} value={title} placeholder="예: 결정 → 할 일 변환" onChange={(e) => setTitle(e.target.value)} />
          </label>
        </>
      )}
      <div className={s.btns}>
        <button type="button" className={`${s.btn} ${s.primary}`} disabled={busy} onClick={submit}>{target === "new" ? "결론 만들기" : "근거로 잇기"}</button>
        <button type="button" className={s.btn} onClick={api.cancelLink}>취소</button>
      </div>
    </>
  );
}

function NodePanel({ api, node: n }: { api: PanelApi; node: ReasonNode }) {
  const { state } = api;
  const flags = (api.flags.get(n.id) ?? []).filter((f) => f !== "tidied");
  const bodyId = useId();
  const supports = state.syllogisms.filter((y) => y.conclusionId === n.id);
  const uses = state.syllogisms.filter((y) => y.majorId === n.id || y.minorId === n.id);
  const objections = state.objections.filter((o) => o.targetId === n.id);
  const target = n.kind === "objection" ? state.objections.find((o) => o.objectionId === n.id)?.targetId : undefined;
  const title = (id: string) => (state.nodes[id] ? nodeTitle(state.nodes[id]) : "");
  const cut = async (id: string) => {
    const r = await api.run(removeSyllogism({ spaceId: api.spaceId, id }));
    if (r !== undefined) await api.reload();
  };
  return (
    <>
      <div className={s.ph}>
        <span className={s.chip}><i className={s.dot} style={{ background: KIND_COLOR[n.kind] }} />{KIND_LABEL[n.kind]}</span>
        <div className={s.badges}>{flags.map((f) => <span key={f} className={s.b} data-tone={FLAG_TONE[f]}>{FLAG_LABEL[f]}</span>)}</div>
      </div>
      {n.feature ? <FeaturePanel api={api} node={n} /> : (
        <label className={s.lab} htmlFor={bodyId}>문장
          <DraftArea id={bodyId} maxLength={300} value={n.body} keep onSend={(text) => api.setBody(n.id, text)} />
        </label>
      )}

      <div className={s.btns}>
        {n.kind === "conclusion" && <button type="button" className={s.btn} onClick={() => api.askWhy(n.id)}>왜? 근거 더하기</button>}
        {n.kind !== "goal" && n.kind !== "objection" && <button type="button" className={s.btn} onClick={() => api.object(n.id)}>그런데? 반론</button>}
        {n.kind !== "goal" && <button type="button" className={s.btn} onClick={() => api.toggleReject(n.id)}>{n.rejected ? "거부 되돌리기" : "틀린 것 같아요 (거부)"}</button>}
        {n.kind !== "goal" && (
          <button type="button" className={`${s.btn} ${api.confirmDel === n.id ? s.confirm : s.danger}`} onClick={() => api.remove(n.id)}>
            {api.confirmDel === n.id ? "정말 삭제" : "삭제"}
          </button>
        )}
      </div>

      {target && state.nodes[target] && (
        <div className={s.sec}><b>반박하는 카드</b>
          <div className={s.syl}><button type="button" onClick={() => api.go(target)}><span>대상</span><span>{title(target)}</span></button></div>
        </div>
      )}

      {n.kind === "conclusion" && (
        <div className={s.sec}>
          <b>근거 · 삼단논법 {supports.length}</b>
          {supports.length ? supports.map((y) => {
            const broken = [y.majorId, y.minorId].some((p) => state.nodes[p]?.rejected || api.flags.get(p)?.includes("shaky"));
            return (
              <div key={y.id} className={s.syl}>
                {[["대전제", y.majorId], ["소전제", y.minorId]].map(([label, id]) => (
                  <button key={id} type="button" className={state.nodes[id]?.rejected ? s.x2 : undefined} onClick={() => api.go(id)}>
                    <span>{label}</span><span>{title(id)}</span>
                  </button>
                ))}
                <button type="button" onClick={() => cut(y.id)}><span>{broken ? "흔들림" : ""}</span><span className={s.tiny}>이 근거 끊기</span></button>
              </div>
            );
          }) : <p className={s.tiny}>아직 근거가 없어요. 「왜? 근거 더하기」로 전제 두 개를 붙이세요.</p>}
        </div>
      )}

      {uses.length > 0 && (
        <div className={s.sec}>
          <b>이 카드에서 나온 결론 {uses.length}</b>
          <div className={s.syl}>
            {uses.map((y) => <button key={y.id} type="button" onClick={() => api.go(y.conclusionId)}><span>∴</span><span>{title(y.conclusionId)}</span></button>)}
          </div>
        </div>
      )}

      {objections.length > 0 && (
        <div className={s.sec}>
          <b>반론 {objections.length}</b>
          <div className={s.syl}>
            {objections.map((o) => <button key={o.objectionId} type="button" onClick={() => api.go(o.objectionId)}><span>반론</span><span>{title(o.objectionId)}</span></button>)}
          </div>
        </div>
      )}

      {n.kind !== "goal" && <Sources api={api} node={n} />}
    </>
  );
}

function FeaturePanel({ api, node: n }: { api: PanelApi; node: ReasonNode }) {
  const f = n.feature!;
  const ids = { title: useId(), body: useId(), page: useId(), inc: useId(), exc: useId(), crit: useId(), list: useId() };
  const [crit, setCrit] = useState("");
  const [issueBusy, setIssueBusy] = useState(false);
  const setCriteria = (criteria: ReasonFeature["criteria"]) => api.patchNode(n.id, { feature: { ...f, criteria } });
  const addCrit = async () => {
    const body = crit.trim();
    if (!body) return;
    const id = crypto.randomUUID();
    setCriteria([...f.criteria, { id, body: body.slice(0, 200), met: false }]);
    setCrit("");
    await api.run(addReasonCriterion({ spaceId: api.spaceId, nodeId: n.id, id, body: body.slice(0, 200) }));
  };
  const toIssue = async () => {
    setIssueBusy(true);
    const r = await api.run(issueFromConclusion({ spaceId: api.spaceId, id: n.id }));
    setIssueBusy(false);
    if (!r) return;
    api.patchNode(n.id, ({ feature }) => feature ? { feature: { ...feature, issues: { ...feature.issues, total: feature.issues.total + 1 } } } : {});
    api.say("이슈를 만들었어요", { href: `/s/${api.spaceId}?tab=issues`, linkLabel: "이슈 보기" });
  };
  return (
    <>
      <label className={s.lab} htmlFor={ids.title}>기능 이름
        <DraftInput id={ids.title} maxLength={80} value={f.title} keep onSend={(title) => api.setFeature(n.id, { title })} />
      </label>
      <label className={s.lab} htmlFor={ids.body}>결론 문장
        <DraftArea id={ids.body} maxLength={300} value={n.body} keep onSend={(text) => api.setBody(n.id, text)} />
      </label>
      <div className={s.sec}>
        <b>기능 정리</b>
        <label className={s.lab} htmlFor={ids.page}>화면 <span className={s.tiny}>이 기능이 들어갈 페이지</span>
          <DraftInput id={ids.page} list={ids.list} maxLength={60} value={f.page} placeholder="예: 노트 편집"
            onSend={(page) => api.setFeature(n.id, { page })} onLeave={api.addPage} />
          <datalist id={ids.list}>{api.state.pages.map((p) => <option key={p} value={p} />)}</datalist>
        </label>
        <div>
          <span className={s.lab}>우선순위</span>
          <div className={s.seg} role="group" aria-label="우선순위">
            {(["high", "normal", "low"] as const).map((p) => (
              <button key={p} type="button" aria-pressed={f.priority === p} onClick={() => api.setFeature(n.id, { priority: p }, 0)}>{PRIORITY_LABEL[p]}</button>
            ))}
          </div>
        </div>
        <label className={s.lab} htmlFor={ids.inc}>포함 범위
          <DraftArea id={ids.inc} maxLength={2000} value={f.scopeIn} placeholder="이번에 만드는 것" onSend={(scopeIn) => api.setFeature(n.id, { scopeIn })} />
        </label>
        <label className={s.lab} htmlFor={ids.exc}>제외 범위
          <DraftArea id={ids.exc} maxLength={2000} value={f.scopeOut} placeholder="이번에 만들지 않는 것" onSend={(scopeOut) => api.setFeature(n.id, { scopeOut })} />
        </label>
      </div>
      <div className={s.sec}>
        <b>완료 기준 {f.criteria.length ? `${f.criteria.filter((c) => c.met).length}/${f.criteria.length}` : ""}</b>
        {f.criteria.length > 0 && (
          <ul className={s.crit}>
            {f.criteria.map((c) => (
              <li key={c.id} data-met={c.met}>
                <input type="checkbox" checked={c.met} aria-label={`${c.body} 충족`}
                  onChange={(e) => {
                    setCriteria(f.criteria.map((x) => (x.id === c.id ? { ...x, met: e.target.checked } : x)));
                    void api.run(updateReasonCriterion({ spaceId: api.spaceId, id: c.id, met: e.target.checked }));
                  }} />
                <CriterionText key={c.body} body={c.body} onSave={(body) => {
                  // 화면이 아는 값도 함께 바꾼다. 안 그러면 원래 문장으로 되돌릴 때 "그대로"라며 저장하지 않는다.
                  setCriteria(f.criteria.map((x) => (x.id === c.id ? { ...x, body } : x)));
                  void api.run(updateReasonCriterion({ spaceId: api.spaceId, id: c.id, body }));
                }} />
                <button type="button" className={s.x} aria-label={`${c.body} 지우기`}
                  onClick={() => { setCriteria(f.criteria.filter((x) => x.id !== c.id)); void api.run(deleteReasonCriterion({ spaceId: api.spaceId, id: c.id })); }}>×</button>
              </li>
            ))}
          </ul>
        )}
        <div className={s.row}>
          <input id={ids.crit} className={s.field} maxLength={200} value={crit} placeholder="예: 결정 문장을 고르면 할 일이 생긴다" aria-label="완료 기준 추가"
            onChange={(e) => setCrit(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); void addCrit(); } }} />
          <button type="button" className={s.btn} onClick={() => void addCrit()}>추가</button>
        </div>
      </div>
      <div className={s.sec}>
        <b>상태</b>
        <div className={s.seg} role="group" aria-label="정리 상태">
          <button type="button" aria-pressed={f.status === "draft"} onClick={() => api.setFeature(n.id, { status: "draft" }, 0)}>생각 중</button>
          <button type="button" aria-pressed={f.status === "tidied"} onClick={() => api.setFeature(n.id, { status: "tidied" }, 0)}>정리됨</button>
        </div>
        <p className={s.tiny}>정리됨은 잠금이 아니에요. 계속 고칠 수 있어요.</p>
        <div className={s.btns}>
          <button type="button" className={`${s.btn} ${s.primary}`} disabled={issueBusy} onClick={toIssue}>이슈로 만들기</button>
          {f.issues.total > 0 && <span className={s.tiny}>연결된 이슈 {f.issues.total}개 · 닫힘 {f.issues.closed}</span>}
        </div>
      </div>
    </>
  );
}

/** 완료 기준 문장 고치기. 칸을 떠날 때 한 번만 저장한다. */
function CriterionText({ body, onSave }: { body: string; onSave: (body: string) => void }) {
  return (
    <input className={s.field} maxLength={200} defaultValue={body} aria-label="완료 기준 문장"
      onBlur={(e) => {
        const v = e.target.value.trim();
        if (!v || v === body) { e.target.value = body; return; }
        onSave(v);
      }} />
  );
}

/** 근거 출처. 이 전제가 어디서 나왔는지(노트·이슈·대화) 붙인다. 출처 없는 전제는 "가정"으로 표시된다. */
function Sources({ api, node: n }: { api: PanelApi; node: ReasonNode }) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<"note" | "issue" | "message">("note");
  const [q, setQ] = useState("");
  const [cands, setCands] = useState<{ id: string; label: string }[] | null>(null);
  useEffect(() => {
    if (!open) return;
    let live = true;
    const t = setTimeout(async () => {
      const r = await listReasonSourceCandidates({ spaceId: api.spaceId, kind, q }).catch(() => null);
      if (live) setCands(r && r.ok ? r.data : []);
    }, 250);
    return () => { live = false; clearTimeout(t); };
  }, [open, kind, q, api.spaceId]);
  const link = async (targetId: string) => {
    const r = await api.run(linkReasonSource({ spaceId: api.spaceId, nodeId: n.id, kind, targetId }));
    if (r) api.patchNode(n.id, ({ sources }) => sources.some((x) => x.kind === r.kind && x.targetId === r.targetId) ? {} : { sources: [...sources, r] });
  };
  const unlink = (src: ReasonNode["sources"][number]) => {
    api.patchNode(n.id, { sources: n.sources.filter((x) => !(x.kind === src.kind && x.targetId === src.targetId)) });
    void api.run(unlinkReasonSource({ spaceId: api.spaceId, nodeId: n.id, kind: src.kind, targetId: src.targetId }));
  };
  const href = (src: ReasonNode["sources"][number]) =>
    src.kind === "note" ? `/s/${api.spaceId}/n/${src.targetId}` : src.kind === "issue" ? `/s/${api.spaceId}?tab=issues` : `/s/${api.spaceId}?tab=chat`;
  return (
    <div className={s.sec}>
      <b>출처 {n.sources.length}</b>
      {n.sources.map((src) => (
        <div key={`${src.kind}${src.targetId}`} className={s.src}>
          <b>{SOURCE_LABEL[src.kind]}</b>
          <span><a href={href(src)}>{src.label || "(제목 없음)"}</a></span>
          <button type="button" className={s.x} aria-label="출처 떼기" onClick={() => unlink(src)}>×</button>
        </div>
      ))}
      {!n.sources.length && <p className={s.tiny}>출처가 없으면 「가정」으로 표시돼요. 회의 노트나 이슈, 대화를 붙여 근거를 남기세요.</p>}
      {open ? (
        <>
          <div className={s.seg} role="group" aria-label="출처 종류">
            {(["note", "issue", "message"] as const).map((k) => (
              <button key={k} type="button" aria-pressed={kind === k} onClick={() => { setKind(k); setCands(null); }}>{SOURCE_LABEL[k]}</button>
            ))}
          </div>
          <input className={s.field} maxLength={60} value={q} placeholder="찾기" aria-label="출처 찾기" onChange={(e) => setQ(e.target.value)} />
          <ul className={s.cands}>
            {cands === null ? <li className={s.tiny}>불러오는 중…</li>
              : cands.length ? cands.map((c) => <li key={c.id}><button type="button" onClick={() => void link(c.id)}>{c.label || "(제목 없음)"}</button></li>)
              : <li className={s.tiny}>찾은 기록이 없어요</li>}
          </ul>
          <div className={s.btns}><button type="button" className={s.btn} onClick={() => setOpen(false)}>닫기</button></div>
        </>
      ) : <div className={s.btns}><button type="button" className={s.btn} onClick={() => setOpen(true)}>+ 출처 붙이기</button></div>}
    </div>
  );
}
