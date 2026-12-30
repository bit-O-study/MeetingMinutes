"use client";

import { startTransition, useActionState, useEffect, useRef, useState } from "react";
import { unstable_rethrow, useRouter } from "next/navigation";
import type { issues } from "@/lib/db/schema";
import { resolveRawIssue, saveIssue } from "@/lib/actions/issues";
import { ISSUE_PRIORITIES, ISSUE_STATUSES } from "@/lib/issue-labels";
import styles from "./Issues.module.css";
import formStyles from "./Form.module.css";

type Issue = typeof issues.$inferSelect;
// 색 띠·칩 — 클래스 이름은 Tailwind 가 찾을 수 있게 글자 그대로 적는다.
const STRIPE = { raw: "[--stripe:var(--line)]", high: "[--stripe:var(--danger)]", normal: "[--stripe:var(--accent)]", low: "[--stripe:var(--line-2)]" } as const;
const STATUS_CHIP = { raw: "bg-surface-2 text-ink-3", open: "bg-surface-2 text-ink-2", in_progress: "bg-accent-soft text-accent", closed: "bg-ok-soft text-ok" } as const;
const PRIORITY_CHIP = { high: "bg-danger-soft text-danger", normal: "bg-surface-2 text-ink-2", low: "bg-surface-2 text-ink-3" } as const;
type Member = { id: string; name: string | null };
// 생성 화면과 입력 규격을 공유해 모바일에서도 같은 크기로 읽고 조작한다.
const input = formStyles.input;

/** 연결이 끊기면 서버 액션이 예외를 던져 화면 전체가 오류로 바뀐다. 안내로 돌려 적던 글을 지킨다. */
async function saveIssueSafely(state: Awaited<ReturnType<typeof saveIssue>>, form: FormData) {
  try { return await saveIssue(state, form); } catch (error) {
    unstable_rethrow(error);
    return { ok: false, message: "저장됐는지 확인하지 못했습니다. 연결을 확인하고 목록에 없으면 다시 눌러 주세요." };
  }
}

function IssueForm({ spaceId, members, issue }: { spaceId: string; members: Member[]; issue?: Issue }) {
  const [state, action, pending] = useActionState(saveIssueSafely, { ok: false, message: "" });
  const formRef = useRef<HTMLFormElement>(null);
  // 새 이슈를 등록한 뒤에만 비운다. 실패하면 적던 글이 그대로 남아야 한다.
  useEffect(() => { if (state.ok && !issue) formRef.current?.reset(); }, [state, issue]);
  // action 속성으로만 넘기면 React가 실패해도 입력을 비워서 직접 보낸다.
  return <form ref={formRef} action={action} onSubmit={event => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    startTransition(() => action(data));
  }}>
    {/* 저장하는 동안 적은 글은 성공 뒤 비울 때 함께 사라진다. 그동안 입력을 잠근다. */}
    <fieldset disabled={pending} className="min-w-0 space-y-3">
    <input type="hidden" name="spaceId" value={spaceId} />
    {issue && <><input type="hidden" name="id" value={issue.id} /><input type="hidden" name="version" value={issue.version} /></>}
    <label className="block space-y-1 text-sm"><span>제목</span><input name="title" required maxLength={200} defaultValue={issue?.title} className={input} /></label>
    <label className="block space-y-1 text-sm"><span>내용</span><textarea name="body" rows={4} maxLength={10000} defaultValue={issue?.body} className={input + " h-auto py-3"} /></label>
    <div className="grid gap-3">
      <label className="space-y-1 text-sm"><span>상태</span><select name="status" defaultValue={issue?.status === "raw" ? "open" : issue?.status ?? "open"} className={input}>{Object.entries(ISSUE_STATUSES).filter(([value]) => value !== "raw").map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      <label className="space-y-1 text-sm"><span>우선순위</span><select name="priority" defaultValue={issue?.priority ?? "normal"} className={input}>{Object.entries(ISSUE_PRIORITIES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      <label className="space-y-1 text-sm"><span>담당자</span><select name="assigneeId" defaultValue={issue?.assigneeId ?? ""} className={input}><option value="">미지정</option>{members.map((member) => <option key={member.id} value={member.id}>{member.name ?? "이름 없음"}</option>)}</select></label>
    </div>
    {state.message && <p role={state.ok ? "status" : "alert"} className="text-sm text-ink-2">{state.message}</p>}
    <button disabled={pending} className="inline-flex h-11 items-center justify-center gap-1.5 rounded-lg md:h-9 bg-accent px-5 text-sm font-medium text-on-accent hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-45">{pending ? "저장 중…" : issue?.status === "raw" ? "실제 이슈로 등록" : issue ? "이슈 수정" : "이슈 등록"}</button>
    </fieldset>
  </form>;
}

export function IssuePanel({ spaceId, members, rows }: { spaceId: string; members: Member[]; rows: Issue[] }) {
  const router = useRouter();
  const [checked, setChecked] = useState<Record<string, number>>({});
  const [cleaning, setCleaning] = useState(false);
  const [cleanupMessage, setCleanupMessage] = useState("");
  const cleanupLock = useRef(false);
  const rawRows = rows.filter(issue => issue.status === "raw");
  const selectedRaw = rawRows.filter(issue => checked[issue.id] !== undefined);
  async function removeSelected() {
    if (cleanupLock.current || !selectedRaw.length) return;
    if (!window.confirm(`선택한 후보 ${selectedRaw.length}개를 삭제할까요? 되돌릴 수 없습니다. 채팅 원문은 유지됩니다.`)) return;
    cleanupLock.current = true;
    setCleaning(true);
    setCleanupMessage("");
    let removed = 0;
    try {
      // 선택 당시 버전으로 하나씩 처리해 동료가 가공한 후보와 실패한 항목을 보존한다.
      for (const issue of selectedRaw) {
        const form = new FormData();
        form.set("spaceId", spaceId); form.set("id", issue.id);
        form.set("version", String(checked[issue.id])); form.set("operation", "delete");
        try {
          const result = await resolveRawIssue({ ok: false, message: "" }, form);
          if (result.ok) {
            removed++;
            setChecked(current => { const next = { ...current }; delete next[issue.id]; return next; });
          }
        } catch { /* 연결 실패 항목도 남겨 두고 결과에서 재확인을 안내한다. */ }
      }
      const failed = selectedRaw.length - removed;
      setCleanupMessage(`${removed}개 삭제했습니다.${failed ? ` ${failed}개는 변경되었거나 처리하지 못했습니다. 새로고침 후 다시 선택해 주세요.` : " 채팅 원문은 유지됩니다."}`);
      router.refresh();
    } finally { setCleaning(false); cleanupLock.current = false; }
  }
  const [creating, setCreating] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const panelRef = useRef<HTMLElement>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  function closePanel() {
    setSelectedId(null);
    setCreating(false);
    // 패널이 숨겨져도 키보드 사용자가 목록에서 이어서 이동할 수 있게 한다.
    triggerRef.current?.focus();
  }
  // 좁은 화면의 패널은 목록 위에 있으므로 선택한 뒤 실제 편집 위치로 이동한다.
  useEffect(() => {
    if ((selectedId || creating) && window.matchMedia("(max-width: 767px)").matches) {
      panelRef.current?.scrollIntoView({ block: "start" });
      panelRef.current?.focus({ preventScroll: true });
    }
  }, [selectedId, creating]);
  useEffect(() => {
    const selectLinked = () => {
      const id = new URLSearchParams(window.location.search).get("issue") ?? window.location.hash.replace(/^#issue-/, "");
      if (rows.some(issue => issue.id === id)) setSelectedId(id);
    };
    selectLinked();
    window.addEventListener("hashchange", selectLinked);
    return () => window.removeEventListener("hashchange", selectLinked);
  }, [rows]);
  const selected = rows.find(issue => issue.id === selectedId);
  const hasSource = selected && (selected.originalBody != null || selected.sourceMessageId != null || selected.status === "raw");
  return <section className={`${styles.root} ${!selected && !creating ? styles.idleRoot : ""}`} aria-label="프로젝트 이슈">
    {rawRows.length > 0 && <div className={styles.reviewBar}>
      <div><strong>후보 정리</strong><p>불필요한 후보를 선택해 정리하고, 실행할 항목은 이슈로 등록하세요.</p></div>
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" disabled={cleaning} checked={rawRows.every(issue => checked[issue.id] !== undefined)} onChange={event => setChecked(event.target.checked ? Object.fromEntries(rawRows.map(issue => [issue.id, issue.version])) : {})} />이 페이지 후보 전체 선택</label>
        <button type="button" disabled={cleaning || !selectedRaw.length} onClick={() => void removeSelected()} className="min-h-11 rounded-lg bg-danger-soft px-3 md:min-h-9 text-sm text-danger disabled:opacity-45">{cleaning ? "삭제 중…" : `선택 삭제 (${selectedRaw.length})`}</button>
      </div>
    </div>}
    {cleanupMessage && <p role="status" className="col-span-full text-sm text-ink-2">{cleanupMessage}</p>}
    <button type="button" aria-expanded={creating} aria-controls="issue-detail" onClick={event => { triggerRef.current = event.currentTarget; setCreating(!creating); setSelectedId(null); }} className={styles.create}>{creating ? "등록 닫기" : "+ 새 이슈"}</button>
    <ul className={styles.list}>{rows.map(issue => <li key={issue.id} id={`issue-${issue.id}`} className={`${styles.row} ${STRIPE[issue.status === "raw" ? "raw" : issue.priority]}`}>
      {issue.status === "raw" && <label className={styles.check}><input type="checkbox" aria-label={`${issue.title} 선택`} disabled={cleaning} checked={checked[issue.id] !== undefined} onChange={event => setChecked(current => { const next = { ...current }; if (event.target.checked) next[issue.id] = issue.version; else delete next[issue.id]; return next; })} /></label>}
      <button type="button" disabled={cleaning} aria-pressed={selectedId === issue.id} aria-controls="issue-detail" className={selectedId === issue.id ? styles.selected : ""} onClick={event => { triggerRef.current = event.currentTarget; setCreating(false); setSelectedId(issue.id); }}>
        <span className={styles.title}>{issue.title}</span>
        {issue.body && <span className="mt-2 block line-clamp-2 whitespace-pre-wrap break-words text-xs leading-6 text-ink-2">{issue.body}</span>}
        <span className={styles.meta}>
          <span className={`rounded-md px-2 py-0.5 ${STATUS_CHIP[issue.status]}`}>{issue.status === "raw" ? "검토 대기" : ISSUE_STATUSES[issue.status]}</span>
          {issue.status !== "raw" && <span className={`rounded-md px-2 py-0.5 ${PRIORITY_CHIP[issue.priority]}`}>우선순위 {ISSUE_PRIORITIES[issue.priority]}</span>}
          <span>{members.find(member => member.id === issue.assigneeId)?.name ?? "담당 없음"}</span>
        </span>
      </button>
    </li>)}{!rows.length && <li className={styles.empty}>표시할 이슈가 없어요.</li>}</ul>
    <aside ref={panelRef} tabIndex={-1} id="issue-detail" className={`${styles.panel} ${!selected && !creating ? styles.idlePanel : ""}`} aria-label="이슈 편집 · 원문 보기">
      <div className={styles.panelHead}><h2>{creating ? "새 이슈" : "이슈 편집 · 원문 보기"}</h2>{(selected || creating) && <button type="button" onClick={closePanel}>닫기</button>}</div>
      {creating ? <IssueForm spaceId={spaceId} members={members} /> : selected ? <>
        {hasSource && <section className={styles.source}><h3>채팅 원문</h3>{!selected.sourceMessageId && selected.originalBody != null && <p>원본 메시지가 삭제되었습니다. 이슈에 담긴 사본입니다.</p>}<p>{selected.originalBody ?? (selected.status === "raw" ? selected.body : "보관된 원문 사본이 없습니다.")}</p></section>}
        <fieldset disabled={cleaning}>
          <IssueForm key={`${selected.id}:${selected.version}`} spaceId={spaceId} members={members} issue={selected} />
          {selected.status === "raw" && <RawIssueActions key={selected.version} spaceId={spaceId} issue={selected} />}
        </fieldset>
        {hasSource && <p className="mt-5 text-xs leading-6 text-ink-3">이슈 내용을 정리하거나 원본 메시지를 삭제해도 여기에 담긴 원문 사본은 유지됩니다.</p>}
      </> : <p className={styles.empty}>목록에서 이슈를 선택하면<br />원문을 보고 내용을 정리할 수 있어요.</p>}
    </aside>
  </section>;
}

function RawIssueActions({ spaceId, issue }: { spaceId: string; issue: Issue }) {
  const [state, action, pending] = useActionState(resolveRawIssue, { ok: false, message: "" });
  return <form action={action} className="mt-3 space-y-2">
    <input type="hidden" name="spaceId" value={spaceId} /><input type="hidden" name="id" value={issue.id} /><input type="hidden" name="version" value={issue.version} />
    <div className="flex gap-2"><button name="operation" value="complete" disabled={pending} className="rounded-xl bg-ok-soft px-3 py-2 text-sm font-medium text-ok disabled:opacity-45">{pending ? "처리 중…" : "완료 처리"}</button>
    <button name="operation" value="delete" disabled={pending} onClick={event => { if (!window.confirm("검토 후보를 삭제할까요? 채팅 원문은 유지됩니다.")) event.preventDefault(); }} className="rounded-xl bg-danger-soft px-3 py-2 text-sm font-medium text-danger disabled:opacity-45">삭제</button></div>
    {state.message && <p role={state.ok ? "status" : "alert"} className="text-sm text-ink-2">{state.message}</p>}
  </form>;
}
