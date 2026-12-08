"use server";

/**
 * 논리 거미줄 서버 액션 (docs/REASON-WEB.md).
 *
 * 모든 액션은 첫 줄에서 스페이스 권한을 확인하고(원칙 1), 요청에 나온 카드 id가 전부 그
 * 스페이스 것인지 다시 확인한다. 다른 스페이스의 카드 id를 섞어 보내도 "없음"으로만 답한다(원칙 6).
 *
 * 화면은 낙관적으로 먼저 그리고 결과만 받는다. 그래서 대부분 revalidate 하지 않는다 —
 * 이 데이터를 보는 화면은 거미줄 캔버스 하나뿐이고 그 화면이 상태를 쥐고 있다.
 */
import { randomUUID } from "node:crypto";
import { and, asc, count, desc, eq, ilike, inArray, isNull, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { requireSpaceMember } from "@/lib/access";
import { db } from "@/lib/db";
import {
  issues, notes, projectMessages, reasonCriteria, reasonFeatures, reasonNodes, reasonObjections, reasonSources, reasonSyllogisms,
  type FeaturePriority, type FeatureStatus, type ReasonKind, type ReasonSourceKind,
} from "@/lib/db/schema";
import {
  addCardsInput, addCriterionInput, candidatesInput, featureInput, likePattern, moveNodesInput, nodeRef, rejectInput,
  sourceInput, updateBodyInput, updateCriterionInput,
} from "@/lib/reason-input";
import { canBePremise, wouldCycle, type Web } from "@/lib/reasoning";

type Result<T = null> = { ok: true; data: T } | { ok: false; error: string };
const fail = (error: string) => ({ ok: false, error }) as const;
const done = <T,>(data: T) => ({ ok: true, data }) as const;
const STALE = "다른 사람이 먼저 고쳤거나 카드를 찾을 수 없어요. 새로 불러온 뒤 다시 시도해 주세요.";
const BAD = "요청을 확인해 주세요.";

export type ReasonSource = { kind: ReasonSourceKind; targetId: string; label: string };
export type ReasonCriterion = { id: string; body: string; met: boolean };
export type ReasonFeature = {
  title: string; page: string; priority: FeaturePriority; scopeIn: string; scopeOut: string; status: FeatureStatus; version: number;
  criteria: ReasonCriterion[];
  issues: { total: number; closed: number };
};
export type ReasonNode = {
  id: string; kind: ReasonKind; body: string; x: number; y: number; w: number; h: number | null;
  rejected: boolean; version: number; sources: ReasonSource[]; feature: ReasonFeature | null;
};
export type ReasonWebData = {
  nodes: ReasonNode[];
  syllogisms: { id: string; majorId: string; minorId: string; conclusionId: string }[];
  objections: { objectionId: string; targetId: string }[];
  /** 이 프로젝트에서 이미 쓴 화면 이름. 화면 칸 고르기에 제안으로 쓴다. */
  pages: string[];
};

/** 요청에 나온 카드가 이 스페이스 것인지. 없거나 남의 것이면 같은 답(원칙 6). */
async function cardsIn(spaceId: string, ids: string[]) {
  if (!ids.length) return new Map<string, ReasonKind>();
  const rows = await db.select({ id: reasonNodes.id, kind: reasonNodes.kind }).from(reasonNodes)
    .where(and(eq(reasonNodes.spaceId, spaceId), inArray(reasonNodes.id, [...new Set(ids)])));
  return new Map(rows.map((r) => [r.id, r.kind]));
}

/** 출처 대상이 이 스페이스에 있는지와 표시 이름. 지워진 노트·사라진 메시지는 없는 것으로 본다. */
async function sourceLabels(spaceId: string, kind: ReasonSourceKind, ids: string[]): Promise<Map<string, string>> {
  if (!ids.length) return new Map();
  const unique = [...new Set(ids)];
  if (kind === "note") {
    const rows = await db.select({ id: notes.id, label: notes.title }).from(notes)
      .where(and(eq(notes.spaceId, spaceId), isNull(notes.deletedAt), inArray(notes.id, unique)));
    return new Map(rows.map((r) => [r.id, r.label]));
  }
  if (kind === "issue") {
    const rows = await db.select({ id: issues.id, label: issues.title }).from(issues)
      .where(and(eq(issues.spaceId, spaceId), inArray(issues.id, unique)));
    return new Map(rows.map((r) => [r.id, r.label]));
  }
  const rows = await db.select({ id: projectMessages.id, label: sql<string>`left(${projectMessages.body}, 60)` }).from(projectMessages)
    .where(and(eq(projectMessages.spaceId, spaceId), inArray(projectMessages.id, unique)));
  return new Map(rows.map((r) => [r.id, r.label.replace(/\s+/g, " ").trim()]));
}

/** 거미줄 전체. 처음 여는 프로젝트에는 목표 카드를 하나 만들어 둔다 — 빈 캔버스는 시작점이 없다. */
export async function getReasonWeb(spaceId: string): Promise<ReasonWebData> {
  const { space } = await requireSpaceMember(spaceId);
  // 동시에 처음 열어도 부분 유일 인덱스(목표는 하나)가 두 번째를 막는다.
  await db.insert(reasonNodes).values({
    id: randomUUID(), spaceId, kind: "goal", body: `${space.name}이(가) 지키려는 목표를 적어 주세요`.slice(0, 300), x: -128, y: -48, w: 256,
  }).onConflictDoNothing();

  const [nodeRows, syllogisms, objectionRows, sourceRows, featureRows, criteriaRows, issueRows] = await Promise.all([
    db.select().from(reasonNodes).where(eq(reasonNodes.spaceId, spaceId)).orderBy(asc(reasonNodes.createdAt), asc(reasonNodes.id)),
    db.select({ id: reasonSyllogisms.id, majorId: reasonSyllogisms.majorId, minorId: reasonSyllogisms.minorId, conclusionId: reasonSyllogisms.conclusionId })
      .from(reasonSyllogisms).where(eq(reasonSyllogisms.spaceId, spaceId)).orderBy(asc(reasonSyllogisms.createdAt)),
    db.select({ objectionId: reasonObjections.objectionId, targetId: reasonObjections.targetId }).from(reasonObjections)
      .innerJoin(reasonNodes, eq(reasonNodes.id, reasonObjections.objectionId)).where(eq(reasonNodes.spaceId, spaceId)),
    db.select({ nodeId: reasonSources.nodeId, kind: reasonSources.kind, targetId: reasonSources.targetId }).from(reasonSources)
      .innerJoin(reasonNodes, eq(reasonNodes.id, reasonSources.nodeId)).where(eq(reasonNodes.spaceId, spaceId)).orderBy(asc(reasonSources.createdAt)),
    db.select({ feature: reasonFeatures }).from(reasonFeatures)
      .innerJoin(reasonNodes, eq(reasonNodes.id, reasonFeatures.nodeId)).where(eq(reasonNodes.spaceId, spaceId)),
    db.select({ id: reasonCriteria.id, nodeId: reasonCriteria.nodeId, body: reasonCriteria.body, metAt: reasonCriteria.metAt }).from(reasonCriteria)
      .innerJoin(reasonNodes, eq(reasonNodes.id, reasonCriteria.nodeId)).where(eq(reasonNodes.spaceId, spaceId))
      .orderBy(asc(reasonCriteria.sortOrder), asc(reasonCriteria.createdAt)),
    db.select({ conclusionId: issues.conclusionId, status: issues.status, n: count() }).from(issues)
      .where(and(eq(issues.spaceId, spaceId), sql`${issues.conclusionId} is not null`)).groupBy(issues.conclusionId, issues.status),
  ]);

  const kinds: ReasonSourceKind[] = ["note", "issue", "message"];
  const labels = new Map(await Promise.all(kinds.map(async (k) =>
    [k, await sourceLabels(spaceId, k, sourceRows.filter((s) => s.kind === k).map((s) => s.targetId))] as const)));
  const sources = new Map<string, ReasonSource[]>();
  for (const s of sourceRows) {
    const label = labels.get(s.kind)?.get(s.targetId);
    if (label === undefined) continue; // 사라졌거나 다른 스페이스로 간 대상은 조용히 뺀다
    sources.set(s.nodeId, [...(sources.get(s.nodeId) ?? []), { kind: s.kind, targetId: s.targetId, label }]);
  }
  const criteria = new Map<string, ReasonCriterion[]>();
  for (const c of criteriaRows) criteria.set(c.nodeId, [...(criteria.get(c.nodeId) ?? []), { id: c.id, body: c.body, met: !!c.metAt }]);
  const issueCount = new Map<string, { total: number; closed: number }>();
  for (const r of issueRows) {
    if (!r.conclusionId) continue;
    const cur = issueCount.get(r.conclusionId) ?? { total: 0, closed: 0 };
    cur.total += r.n;
    if (r.status === "closed") cur.closed += r.n;
    issueCount.set(r.conclusionId, cur);
  }
  const features = new Map(featureRows.map(({ feature: f }) => [f.nodeId, f]));

  return {
    nodes: nodeRows.map((n) => {
      const f = features.get(n.id);
      return {
        id: n.id, kind: n.kind, body: n.body, x: n.x, y: n.y, w: n.w, h: n.h, rejected: !!n.rejectedAt, version: n.version,
        sources: sources.get(n.id) ?? [],
        feature: f ? {
          title: f.title, page: f.page, priority: f.priority, scopeIn: f.scopeIn, scopeOut: f.scopeOut, status: f.status, version: f.version,
          criteria: criteria.get(n.id) ?? [], issues: issueCount.get(n.id) ?? { total: 0, closed: 0 },
        } : null,
      };
    }),
    syllogisms,
    objections: objectionRows,
    pages: [...new Set(featureRows.map(({ feature }) => feature.page).filter(Boolean))].sort((a, b) => a.localeCompare(b, "ko")),
  };
}

/** "왜?"·"그래서?"·"그런데?"·전제 추가를 한 트랜잭션으로. 반쪽짜리 추론을 남기지 않는다. */
export async function addReasonCards(input: unknown): Promise<Result> {
  const parsed = addCardsInput.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? BAD);
  const { spaceId, nodes, syllogism, objection } = parsed.data;
  const { userId } = await requireSpaceMember(spaceId);

  const fresh = new Map(nodes.map((n) => [n.id, n.kind as ReasonKind]));
  const refs = [syllogism?.majorId, syllogism?.minorId, syllogism?.conclusionId, objection?.objectionId, objection?.targetId]
    .filter((x): x is string => !!x && !fresh.has(x));
  const existing = await cardsIn(spaceId, refs);
  const kindOf = (id: string) => fresh.get(id) ?? existing.get(id);
  if (refs.some((r) => !existing.has(r))) return fail(STALE);
  if (nodes.some((n) => existing.has(n.id))) return fail(BAD);

  if (syllogism) {
    const [ma, mi, co] = [kindOf(syllogism.majorId), kindOf(syllogism.minorId), kindOf(syllogism.conclusionId)];
    if (!ma || !mi || !canBePremise(ma) || !canBePremise(mi)) return fail("목표와 반론은 전제로 쓸 수 없어요.");
    if (co !== "conclusion") return fail("결론 카드에만 추론을 이을 수 있어요.");
    const all = await db.select({ id: reasonSyllogisms.id, majorId: reasonSyllogisms.majorId, minorId: reasonSyllogisms.minorId, conclusionId: reasonSyllogisms.conclusionId })
      .from(reasonSyllogisms).where(eq(reasonSyllogisms.spaceId, spaceId));
    const web: Web = { nodes: [], syllogisms: all, objections: [] };
    if (wouldCycle(web, syllogism.majorId, syllogism.minorId, syllogism.conclusionId)) return fail("결론이 돌고 돌아 자기 근거가 돼요. 다른 전제를 골라 주세요.");
  }
  if (objection) {
    if (kindOf(objection.objectionId) !== "objection") return fail(BAD);
    const target = kindOf(objection.targetId);
    if (!target || target === "objection") return fail("반론에는 반론을 걸 수 없어요.");
  }
  // 새 반론 카드는 반드시 무언가를 겨눈다. 떠돌이 반론은 "그런데?"의 뜻이 없다.
  if (nodes.some((n) => n.kind === "objection" && n.id !== objection?.objectionId)) return fail("반론은 대상 카드와 함께 만들어 주세요.");

  try {
    await db.transaction(async (tx) => {
      if (nodes.length) {
        await tx.insert(reasonNodes).values(nodes.map((n) => ({ id: n.id, spaceId, kind: n.kind, body: n.body, x: n.x, y: n.y, w: n.w, createdBy: userId })));
        const conclusions = nodes.filter((n) => n.kind === "conclusion");
        if (conclusions.length) {
          await tx.insert(reasonFeatures).values(conclusions.map((n) => ({ nodeId: n.id, title: (n.title ?? Array.from(n.body).slice(0, 40).join("")).trim() })));
        }
      }
      if (syllogism) await tx.insert(reasonSyllogisms).values({ ...syllogism, spaceId, createdBy: userId }).onConflictDoNothing();
      if (objection) await tx.insert(reasonObjections).values(objection);
    });
  } catch {
    return fail("카드를 저장하지 못했어요. 다시 시도해 주세요.");
  }
  return done(null);
}

/** 이미 있는 두 전제와 결론을 잇는다. 같은 결론에 추론이 여럿이면 하나만 멀쩡해도 결론이 선다. */
export async function linkSyllogism(input: unknown): Promise<Result> {
  const parsed = addCardsInput.safeParse(input);
  if (!parsed.success || parsed.data.nodes.length || !parsed.data.syllogism) return fail(BAD);
  return addReasonCards(parsed.data);
}

export async function removeSyllogism(input: unknown): Promise<Result> {
  const parsed = nodeRef.safeParse(input);
  if (!parsed.success) return fail(BAD);
  await requireSpaceMember(parsed.data.spaceId);
  await db.delete(reasonSyllogisms).where(and(eq(reasonSyllogisms.id, parsed.data.id), eq(reasonSyllogisms.spaceId, parsed.data.spaceId)));
  return done(null);
}

export async function updateReasonBody(input: unknown): Promise<Result<{ version: number }>> {
  const parsed = updateBodyInput.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? BAD);
  const { spaceId, id, version, body } = parsed.data;
  await requireSpaceMember(spaceId);
  const [row] = await db.update(reasonNodes).set({ body, version: sql`${reasonNodes.version} + 1`, updatedAt: new Date() })
    .where(and(eq(reasonNodes.id, id), eq(reasonNodes.spaceId, spaceId), eq(reasonNodes.version, version)))
    .returning({ version: reasonNodes.version });
  return row ? done(row) : fail(STALE);
}

/**
 * 끌기·크기·정돈 결과를 한 번에. 버전을 올리지 않는다 — 누가 카드를 옮겼다고 다른 사람이 쓰던
 * 문장 저장이 충돌로 튕기면 안 된다. 위치는 마지막에 놓은 사람 것이 맞다.
 */
export async function moveReasonNodes(input: unknown): Promise<Result> {
  const parsed = moveNodesInput.safeParse(input);
  if (!parsed.success) return fail(BAD);
  const { spaceId, moves } = parsed.data;
  await requireSpaceMember(spaceId);
  const rows = sql.join(moves.map((m) => sql`(${m.id}::uuid, ${m.x}::real, ${m.y}::real, ${m.w}::real, ${m.h}::real)`), sql`, `);
  await db.execute(sql`
    update ${reasonNodes} as n set x = v.x, y = v.y, w = v.w, h = v.h
    from (values ${rows}) as v(id, x, y, w, h)
    where n.id = v.id and n.space_id = ${spaceId}`);
  return done(null);
}

/** 거부는 승인의 반대가 아니라 "이 전제는 틀린 것 같다"는 기록이다. 누구나 되돌린다(원칙 2). */
export async function setReasonRejected(input: unknown): Promise<Result> {
  const parsed = rejectInput.safeParse(input);
  if (!parsed.success) return fail(BAD);
  const { spaceId, id, rejected } = parsed.data;
  const { userId } = await requireSpaceMember(spaceId);
  const [row] = await db.update(reasonNodes).set(rejected ? { rejectedAt: new Date(), rejectedBy: userId } : { rejectedAt: null, rejectedBy: null })
    .where(and(eq(reasonNodes.id, id), eq(reasonNodes.spaceId, spaceId), sql`${reasonNodes.kind} <> 'goal'`)).returning({ id: reasonNodes.id });
  return row ? done(null) : fail(STALE);
}

/** 목표 카드는 지우지 않는다 — 거미줄의 중심이 사라지면 대전제가 매달릴 곳이 없다. */
export async function deleteReasonNode(input: unknown): Promise<Result> {
  const parsed = nodeRef.safeParse(input);
  if (!parsed.success) return fail(BAD);
  const { spaceId, id } = parsed.data;
  await requireSpaceMember(spaceId);
  await db.transaction(async (tx) => {
    // 이 카드를 겨누던 반론 카드는 겨눌 곳이 없어지므로 함께 지운다.
    const orphans = await tx.select({ id: reasonObjections.objectionId }).from(reasonObjections).where(eq(reasonObjections.targetId, id));
    const ids = [id, ...orphans.map((o) => o.id)];
    await tx.delete(reasonNodes).where(and(eq(reasonNodes.spaceId, spaceId), inArray(reasonNodes.id, ids), sql`${reasonNodes.kind} <> 'goal'`));
  });
  return done(null);
}

export async function saveReasonFeature(input: unknown): Promise<Result<{ version: number }>> {
  const parsed = featureInput.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? BAD);
  const { spaceId, nodeId, version, ...values } = parsed.data;
  await requireSpaceMember(spaceId);
  const [row] = await db.update(reasonFeatures).set({ ...values, version: sql`${reasonFeatures.version} + 1`, updatedAt: new Date() })
    .where(and(eq(reasonFeatures.nodeId, nodeId), eq(reasonFeatures.version, version),
      inArray(reasonFeatures.nodeId, db.select({ id: reasonNodes.id }).from(reasonNodes).where(eq(reasonNodes.spaceId, spaceId)))))
    .returning({ version: reasonFeatures.version });
  return row ? done(row) : fail(STALE);
}

const featureInSpace = (spaceId: string) => db.select({ id: reasonNodes.id }).from(reasonNodes).where(and(eq(reasonNodes.spaceId, spaceId), eq(reasonNodes.kind, "conclusion")));

export async function addReasonCriterion(input: unknown): Promise<Result> {
  const parsed = addCriterionInput.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? BAD);
  const { spaceId, nodeId, id, body } = parsed.data;
  await requireSpaceMember(spaceId);
  const [owner] = await db.select({ id: reasonFeatures.nodeId }).from(reasonFeatures)
    .where(and(eq(reasonFeatures.nodeId, nodeId), inArray(reasonFeatures.nodeId, featureInSpace(spaceId)))).limit(1);
  if (!owner) return fail(STALE);
  await db.insert(reasonCriteria).values({
    id, nodeId, body,
    sortOrder: sql`(select coalesce(max(${reasonCriteria.sortOrder}), 0) + 1 from ${reasonCriteria} where ${reasonCriteria.nodeId} = ${nodeId})`,
  }).onConflictDoNothing();
  return done(null);
}

export async function updateReasonCriterion(input: unknown): Promise<Result> {
  const parsed = updateCriterionInput.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? BAD);
  const { spaceId, id, body, met } = parsed.data;
  const { userId } = await requireSpaceMember(spaceId);
  const [row] = await db.update(reasonCriteria).set({
    ...(body !== undefined ? { body } : {}),
    ...(met !== undefined ? { metAt: met ? new Date() : null, metBy: met ? userId : null } : {}),
  }).where(and(eq(reasonCriteria.id, id), inArray(reasonCriteria.nodeId, featureInSpace(spaceId)))).returning({ id: reasonCriteria.id });
  return row ? done(null) : fail(STALE);
}

export async function deleteReasonCriterion(input: unknown): Promise<Result> {
  const parsed = nodeRef.safeParse(input);
  if (!parsed.success) return fail(BAD);
  await requireSpaceMember(parsed.data.spaceId);
  await db.delete(reasonCriteria).where(and(eq(reasonCriteria.id, parsed.data.id), inArray(reasonCriteria.nodeId, featureInSpace(parsed.data.spaceId))));
  return done(null);
}

/** 근거 출처 연결. 대상이 같은 스페이스에 있는지 먼저 본다 — 남의 노트 제목이 새지 않게. */
export async function linkReasonSource(input: unknown): Promise<Result<ReasonSource>> {
  const parsed = sourceInput.safeParse(input);
  if (!parsed.success) return fail(BAD);
  const { spaceId, nodeId, kind, targetId } = parsed.data;
  const { userId } = await requireSpaceMember(spaceId);
  const [cards, label] = await Promise.all([cardsIn(spaceId, [nodeId]), sourceLabels(spaceId, kind, [targetId]).then((m) => m.get(targetId))]);
  if (!cards.has(nodeId) || label === undefined) return fail("연결할 기록을 찾을 수 없어요.");
  await db.insert(reasonSources).values({ nodeId, kind, targetId, createdBy: userId }).onConflictDoNothing();
  return done({ kind, targetId, label });
}

export async function unlinkReasonSource(input: unknown): Promise<Result> {
  const parsed = sourceInput.safeParse(input);
  if (!parsed.success) return fail(BAD);
  const { spaceId, nodeId, kind, targetId } = parsed.data;
  await requireSpaceMember(spaceId);
  await db.delete(reasonSources).where(and(eq(reasonSources.nodeId, nodeId), eq(reasonSources.kind, kind), eq(reasonSources.targetId, targetId),
    inArray(reasonSources.nodeId, db.select({ id: reasonNodes.id }).from(reasonNodes).where(eq(reasonNodes.spaceId, spaceId)))));
  return done(null);
}

/** 출처로 붙일 후보. 권한 범위(이 스페이스)를 먼저 걸고 찾는다(원칙 7). */
export async function listReasonSourceCandidates(input: unknown): Promise<Result<{ id: string; label: string }[]>> {
  const parsed = candidatesInput.safeParse(input);
  if (!parsed.success) return fail(BAD);
  const { spaceId, kind, q } = parsed.data;
  await requireSpaceMember(spaceId);
  const pattern = likePattern(q);
  if (kind === "note") {
    const rows = await db.select({ id: notes.id, label: notes.title }).from(notes)
      .where(and(eq(notes.spaceId, spaceId), isNull(notes.deletedAt), q.trim() ? ilike(notes.title, pattern) : undefined))
      .orderBy(desc(notes.updatedAt)).limit(20);
    return done(rows);
  }
  if (kind === "issue") {
    const rows = await db.select({ id: issues.id, label: issues.title }).from(issues)
      .where(and(eq(issues.spaceId, spaceId), q.trim() ? ilike(issues.title, pattern) : undefined))
      .orderBy(desc(issues.updatedAt)).limit(20);
    return done(rows);
  }
  const rows = await db.select({ id: projectMessages.id, label: sql<string>`left(${projectMessages.body}, 60)` }).from(projectMessages)
    .where(and(eq(projectMessages.spaceId, spaceId), q.trim() ? ilike(projectMessages.body, pattern) : undefined))
    .orderBy(desc(projectMessages.createdAt)).limit(20);
  return done(rows.map((r) => ({ id: r.id, label: r.label.replace(/\s+/g, " ").trim() })));
}

/**
 * 결론에서 이슈를 만든다. 실행 작업은 이슈 한 벌로만 관리하고(원칙 4), 이슈가 결론을 가리켜
 * "이 이슈는 왜 하나요?"에 답한다.
 */
export async function issueFromConclusion(input: unknown): Promise<Result<{ issueId: string }>> {
  const parsed = nodeRef.safeParse(input);
  if (!parsed.success) return fail(BAD);
  const { spaceId, id } = parsed.data;
  const { userId } = await requireSpaceMember(spaceId);
  const [row] = await db.select({ body: reasonNodes.body, feature: reasonFeatures }).from(reasonNodes)
    .innerJoin(reasonFeatures, eq(reasonFeatures.nodeId, reasonNodes.id))
    .where(and(eq(reasonNodes.id, id), eq(reasonNodes.spaceId, spaceId))).limit(1);
  if (!row) return fail(STALE);
  const f = row.feature;
  const body = [
    `왜: ${row.body}`,
    f.page ? `화면: ${f.page}` : "",
    f.scopeIn.trim() ? `포함: ${f.scopeIn.trim()}` : "",
    f.scopeOut.trim() ? `제외: ${f.scopeOut.trim()}` : "",
  ].filter(Boolean).join("\n").slice(0, 10000);
  const [issue] = await db.insert(issues).values({ spaceId, title: f.title.slice(0, 200), body, status: "open", priority: f.priority, createdBy: userId, conclusionId: id })
    .returning({ id: issues.id });
  revalidatePath(`/s/${spaceId}`);
  revalidatePath("/", "layout");
  return done({ issueId: issue.id });
}
