import * as Y from "yjs";

/**
 * 빈 줄에 글 담는 칸(XmlText)을 미리 하나 만들어 둔다.
 *
 * 편집기 라이브러리는 첫 글자를 칠 때에야 칸을 만든다. 둘이 같은 빈 줄에서 동시에
 * 시작하면 칸이 둘이 되고, 각자 두 칸을 하나로 합치며 글자를 복사한다. 그래서 치지 않은
 * 글자가 생기고 순서가 섞였다. 칸이 처음부터 하나면 합칠 일이 없다.
 *
 * 같은 줄에 두 사람이 칸을 만들면 도로 둘이 된다. 그래서 만드는 쪽을 하나로 정한다.
 * - 새로 생긴 줄: 그 줄을 만든 사람(`ownerClient`)
 * - 새 노트의 템플릿: 누가 심어도 같은 항목이 되는 고정 clientID(template-seed.ts)
 * - 예전에 저장된 노트: 서버가 방을 열 때(repairTextSlots)
 */
const TEXT_BLOCKS = new Set(["paragraph", "heading", "codeBlock"]);

export function addTextSlots(root: Y.XmlFragment, ownerClient?: number): number {
  let added = 0;
  const visit = (parent: Y.XmlFragment) => {
    for (const child of parent.toArray()) {
      if (!(child instanceof Y.XmlElement)) continue;
      if (!TEXT_BLOCKS.has(child.nodeName)) { visit(child); continue; }
      if (child.length > 0) continue;
      if (ownerClient !== undefined && child._item?.id.client !== ownerClient) continue;
      child.insert(0, [new Y.XmlText()]);
      added += 1;
    }
  };
  visit(root);
  return added;
}

/**
 * 저장된 문서를 열 때 서버가 칸을 채운다.
 * 노트마다 고정된 clientID로 만들어, 저장 없이 방이 닫혔다 다시 열려도 똑같은 항목이 나온다.
 * 달라지면 그 사이 연결돼 있던 사람의 칸과 합쳐져 다시 둘이 된다.
 */
export function repairTextSlots(doc: Y.Doc, field: string, clientId: number, origin: unknown) {
  const own = doc.clientID;
  doc.clientID = clientId;
  try {
    doc.transact(() => addTextSlots(doc.getXmlFragment(field)), origin);
  } finally {
    doc.clientID = own;
  }
}

/** 문자열에서 Yjs clientID(uint32)를 뽑는다. 0은 일부 도구가 "없음"으로 봐서 피한다. */
export function stableClientId(text: string): number {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) || 1;
}

/** 이 자리가 아직 살아 있는 글 안을 가리키는지. 그렇다면 Yjs가 계산한 위치가 정확하다. */
export function pointsToLiveText(doc: Y.Doc, position: Y.RelativePosition | null): boolean {
  if (!position) return false;
  const at = Y.createAbsolutePositionFromRelativePosition(position, doc);
  if (!at || !(at.type instanceof Y.XmlText)) return false;
  let type: Y.AbstractType<unknown> | null = at.type as unknown as Y.AbstractType<unknown>;
  while (type?._item) {
    if (type._item.deleted) return false;
    type = type._item.parent as Y.AbstractType<unknown> | null;
  }
  return true;
}
