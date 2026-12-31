import { simpleDiffString } from "lib0/diff";
import * as Y from "yjs";

/**
 * 내가 쓰고 있는 줄을 상대가 엔터로 나눴을 때 뒷정리.
 *
 * Yjs에는 "줄 나누기"가 없다. 편집기는 뒷부분을 새 줄에 **복사**하고 원래 줄에서 지운다.
 * 그 순간 상대가 아직 못 받은 내 글자는 원래 줄에 남고, 상대가 받은 조합 중인 글자('녀')는
 * 새 줄에 복사된 채 굳는다. 그래서 '안녕하세요'가 '…녕하세요 | …안녀'로 갈라졌다.
 *
 * 글은 잃거나 늘어나는 것이 갈라지는 것보다 나쁘다. 그래서
 * - 남은 글자가 **모두 내가 친 것**일 때만 옮긴다. 여럿이 함께 옮기면 글자가 두 번 들어간다.
 * - 새 줄에서 지우는 글자는 **내 화면에 실제로 있었던 옛 글**과 맞을 때만 지운다.
 *   길이만 보고 지우면 상대가 새 줄에 친 글자가 사라진다.
 * 조금이라도 다르면 손대지 않는다.
 */
type Letter = { id: string; mine: boolean; char: string };

const HISTORY = 100;
const seen = new WeakMap<Y.XmlText, string[]>();

/** 내가 친 뒤의 줄 모습을 기억한다. 상대가 어느 순간의 글을 복사했는지 알아내는 데 쓴다. */
export function rememberLine(line: Y.XmlText) {
  const list = seen.get(line) ?? [];
  const text = plainText(line);
  if (list.at(-1) === text) return;
  list.push(text);
  if (list.length > HISTORY) list.shift();
  seen.set(line, list);
}

export function plainText(text: Y.XmlText): string {
  return (text.toDelta() as { insert: unknown }[]).map((part) => (typeof part.insert === "string" ? part.insert : "\uFFFC")).join("");
}

function letters(line: Y.XmlText): Letter[] {
  const out: Letter[] = [];
  const me = line.doc?.clientID;
  for (let item = line._start; item; item = item.right) {
    if (item.deleted || !item.countable) continue;
    const text = item.content instanceof Y.ContentString ? item.content.str : null;
    for (let i = 0; i < item.length; i++) {
      out.push({ id: `${item.id.client}:${item.id.clock + i}`, mine: item.id.client === me, char: text?.[i] ?? "\uFFFC" });
    }
  }
  return out;
}

const join = (list: Letter[]) => list.map((letter) => letter.char).join("");

/** 문서에 나오는 순서대로 글줄(글 담는 칸)을 모은다. */
export function textLines(root: Y.XmlFragment): Y.XmlText[] {
  const lines: Y.XmlText[] = [];
  const visit = (parent: Y.XmlFragment) => {
    for (const child of parent.toArray()) {
      if (child instanceof Y.XmlText) lines.push(child);
      else if (child instanceof Y.XmlElement) visit(child);
    }
  };
  visit(root);
  return lines;
}

/** 원래 줄 바로 뒤에 이번에 생긴 줄 가운데 글이 있는 첫 줄. 엔터를 두 번 치면 빈 줄이 사이에 낀다. */
function createdAfter(root: Y.XmlFragment, line: Y.XmlText, known: Set<Y.XmlText>) {
  const lines = textLines(root);
  for (let i = lines.indexOf(line) + 1; i > 0 && i < lines.length && !known.has(lines[i]); i++) {
    if (lines[i].length) return lines[i];
  }
  return null;
}

/** 한 글자는 다른 글에도 흔하다. 새 줄 맨 앞이 아니면 두 글자는 맞아야 같은 글로 본다. */
function find(text: string, part: string) {
  const index = part ? text.indexOf(part) : -1;
  return index === 0 || part.length >= 2 ? index : -1;
}

/**
 * 상대의 변경을 받기 전에 부르고, 받은 뒤 돌려준 함수를 부른다.
 * 내 줄이 나뉘었으면 글을 바로잡고 커서가 가야 할 자리를 돌려준다.
 * `transact`는 옮기기를 되돌리기 기록에 어떻게 남길지 부르는 쪽이 정한다.
 */
export function watchSplit(root: Y.XmlFragment, line: Y.XmlText, caret: number) {
  const before = letters(line);
  const known = new Set(textLines(root));
  return (transact: (work: () => void, part: "stale" | "move") => void): { line: Y.XmlText; offset: number } | null => {
    if (line._item?.deleted) return null;
    const alive = new Set(letters(line).map((letter) => letter.id));
    const at = before.findIndex((letter) => !alive.has(letter.id));
    if (at < 0 || caret <= at) return null;
    const next = createdAfter(root, line, known);
    if (!next) return null;

    const tail = before.slice(at);
    const left = tail.filter((letter) => alive.has(letter.id));
    const gone = join(tail.filter((letter) => !alive.has(letter.id)));
    const created = plainText(next);
    const now = join(tail);

    // 상대가 복사한 순간의 뒷부분. 여럿이 맞으면 가장 긴 것이 새 줄을 가장 많이 설명한다.
    const head = join(before.slice(0, at));
    const copies = [gone, ...(seen.get(line) ?? []).filter((text) => text.startsWith(head)).map((text) => text.slice(at))]
      .filter((copy) => find(created, copy) >= 0)
      .sort((a, b) => b.length - a.length);

    const whole = plainText(line) === head + join(left);
    if (left.length && whole && left.every((letter) => letter.mine)) {
      for (const copy of copies) {
        const change = simpleDiffString(copy, now);
        if (change.insert !== join(left)) continue;
        const start = find(created, copy);
        // 새 줄에 넣을 글자와 원래 줄에서 지울 글자가 같다. 늘거나 줄지 않는다.
        if (change.remove) transact(() => next.delete(start + change.index, change.remove), "stale");
        transact(() => {
          next.insert(start + change.index, change.insert);
          line.delete(at, left.length);
        }, "move");
        return { line: next, offset: start + caret - at };
      }
    }
    // 옮길 글자가 없거나 내 것이 아니면 커서만 따라간다.
    const start = find(created, gone);
    if (start < 0 || left.some((letter) => letter.mine)) return null;
    return { line: next, offset: start + before.slice(at, caret).filter((letter) => !alive.has(letter.id)).length };
  };
}
