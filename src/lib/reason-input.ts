import { z } from "zod";

/**
 * 논리 거미줄 서버 액션의 입력 검증. 클라이언트는 import 하지 않는다(zod가 번들에 딸려 온다).
 * 길이 제한은 DB check와 같다 — 어긋나면 사용자는 알 수 없는 저장 실패를 보게 된다.
 */
const id = z.uuid();
const coord = z.number().finite().min(-100_000).max(100_000);
const width = z.number().finite().min(120).max(900);
const height = z.number().finite().min(40).max(900).nullable();
export const reasonBody = z.string().trim().min(1, "내용을 입력하세요.").max(300, "카드 문장은 300자까지 쓸 수 있습니다.");
const title = z.string().trim().min(1, "기능 이름을 입력하세요.").max(80, "기능 이름은 80자까지 쓸 수 있습니다.");

export const newCard = z.object({
  id,
  kind: z.enum(["major", "minor", "conclusion", "objection"]),
  body: reasonBody,
  x: coord,
  y: coord,
  w: width,
  /** 결론일 때 기능 이름. 비우면 문장 앞부분을 쓴다. */
  title: title.optional(),
}).strict();

/**
 * 카드 추가는 한 번에 묶어 보낸다. "왜?"는 전제 두 장 + 추론, "그래서?"는 결론 + 추론,
 * "그런데?"는 반론 + 연결이라 따로 보내면 중간에 끊겼을 때 반쪽짜리 추론이 남는다.
 */
export const addCardsInput = z.object({
  spaceId: id,
  nodes: z.array(newCard).max(3),
  syllogism: z.object({ id, majorId: id, minorId: id, conclusionId: id }).strict().optional(),
  objection: z.object({ objectionId: id, targetId: id }).strict().optional(),
}).strict().refine((v) => v.nodes.length > 0 || v.syllogism, { message: "추가할 카드가 없습니다." });

export const updateBodyInput = z.object({ spaceId: id, id, version: z.number().int().positive(), body: reasonBody }).strict();

export const moveNodesInput = z.object({
  spaceId: id,
  moves: z.array(z.object({ id, x: coord, y: coord, w: width, h: height }).strict()).min(1).max(300),
}).strict();

export const rejectInput = z.object({ spaceId: id, id, rejected: z.boolean() }).strict();
export const nodeRef = z.object({ spaceId: id, id }).strict();

export const featureInput = z.object({
  spaceId: id,
  nodeId: id,
  version: z.number().int().positive(),
  title,
  page: z.string().trim().max(60, "화면 이름은 60자까지 쓸 수 있습니다."),
  priority: z.enum(["low", "normal", "high"]),
  scopeIn: z.string().max(2000, "포함 범위는 2,000자까지 쓸 수 있습니다."),
  scopeOut: z.string().max(2000, "제외 범위는 2,000자까지 쓸 수 있습니다."),
  status: z.enum(["draft", "tidied"]),
}).strict();

const criterionBody = z.string().trim().min(1, "기준을 입력하세요.").max(200, "완료 기준은 200자까지 쓸 수 있습니다.");
export const addCriterionInput = z.object({ spaceId: id, nodeId: id, id, body: criterionBody }).strict();
export const updateCriterionInput = z.object({ spaceId: id, id, body: criterionBody.optional(), met: z.boolean().optional() }).strict()
  .refine((v) => v.body !== undefined || v.met !== undefined, { message: "바꿀 내용이 없습니다." });

export const sourceKind = z.enum(["note", "issue", "message"]);
export const sourceInput = z.object({ spaceId: id, nodeId: id, kind: sourceKind, targetId: id }).strict();
export const candidatesInput = z.object({ spaceId: id, kind: sourceKind, q: z.string().max(60) }).strict();

/** LIKE 검색어의 와일드카드를 글자 그대로 찾게 한다. "100%"가 모든 것과 맞지 않도록. */
export function likePattern(q: string): string {
  return `%${q.trim().replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}
