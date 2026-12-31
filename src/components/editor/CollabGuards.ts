import { Extension, type Editor } from "@tiptap/core";
import CollaborationCaret from "@tiptap/extension-collaboration-caret";
import type { Node as ProsemirrorNode, ResolvedPos } from "@tiptap/pm/model";
import { Plugin, PluginKey, TextSelection, type EditorState } from "@tiptap/pm/state";
import { Decoration, type DecorationSet, type EditorView } from "@tiptap/pm/view";
import {
  absolutePositionToRelativePosition, getRelativeSelection, relativePositionToAbsolutePosition,
  yCursorPluginKey, ySyncPluginKey, yUndoPluginKey, type ProsemirrorBinding,
} from "@tiptap/y-tiptap";
import { simpleDiffString, simpleDiffStringWithCursor } from "lib0/diff";
import * as Y from "yjs";

import type { RemoteGate } from "@/lib/collab/remote-gate";
import { plainText, rememberLine, watchSplit } from "@/lib/collab/split-repair";
import { addTextSlots, pointsToLiveText } from "@/lib/collab/text-slots";

type SavedSelection = {
  type: string;
  anchor: Y.RelativePosition | null;
  head: Y.RelativePosition | null;
  absAnchor?: number;
  absHead?: number;
};

/**
 * 편집기 라이브러리(@tiptap/y-tiptap)의 공동 편집 동작을 바로잡는다.
 *
 * 1. 새 줄을 만들면 글 담는 칸도 함께 만든다(text-slots.ts).
 * 2. 상대가 글을 바꾼 뒤 내 커서를 되돌릴 때, 정확한 자리를 알면 추측하지 않게 한다.
 *    라이브러리는 줄의 글이 바뀌기만 해도 자리를 못 믿고 "비슷한 줄"을 찾아 옮긴다.
 *    빈 줄이나 같은 글의 줄이 여럿이면 커서가 다른 줄로 튀어 글이 엉뚱한 곳에 들어갔다.
 * 3. 한글 조합 중에는 커서 표시를 다시 그리지 않는다. 표시가 조합 중인 글자 옆에서
 *    움직이면 브라우저가 조합을 끊고 첫 자음을 하나 더 남긴다('ㅇ안녕').
 * 4. 되돌리기·다시 실행 뒤 커서를 그 직전에 있던 자리로 보낸다. 라이브러리는 다시 실행할 때
 *    한 단계 전 자리를 써서 커서가 윗줄에 남았다.
 * 5. 'ㅋㅋㅋ' 가운데에 친 글자를 실제로 친 자리에 넣는다. 앞뒤 글만 비교하면 늘 맨 끝에 친
 *    것으로 보여 상대 커서가 한 칸 밀렸다.
 */
export const CollabGuards = Extension.create<{ gate: RemoteGate | null }>({
  name: "collabGuards",
  addOptions: () => ({ gate: null }),
  addProseMirrorPlugins() {
    const { editor, options: { gate } } = this;
    let redrawQueued = false;
    return [new Plugin({
      key: new PluginKey("collabGuards"),
      filterTransaction: (tr) => {
        if (!gate || !tr.getMeta(yCursorPluginKey)?.awarenessUpdated || tr.docChanged) return true;
        if (editor.isDestroyed || !editor.view.composing) return true;
        if (!redrawQueued) {
          redrawQueued = true;
          gate.run(() => {
            redrawQueued = false;
            if (!editor.isDestroyed) editor.view.dispatch(editor.state.tr.setMeta(yCursorPluginKey, { awarenessUpdated: true }));
          });
        }
        return false;
      },
      view: (view) => {
        const binding = ySyncPluginKey.getState(view.state)?.binding as ProsemirrorBinding | undefined;
        if (!binding) return {};
        guardBinding(binding);
        return { destroy: guardUndo(view, binding) };
      },
    })];
  },
});

function guardBinding(binding: ProsemirrorBinding) {
  const { doc, type } = binding;
  const changed = binding._prosemirrorChanged.bind(binding);
  binding._prosemirrorChanged = (node) => {
    // 한 트랜잭션으로 묶어야 되돌리기와 전송에서 줄과 칸이 갈라지지 않는다.
    doc.transact(() => {
      placeRepeatedText(type, binding.prosemirrorView?.state);
      changed(node);
      addTextSlots(type, doc.clientID);
      const state = binding.prosemirrorView?.state;
      const line = state && lineAt(type, state.selection.$head);
      if (line) rememberLine(line);
    }, ySyncPluginKey);
  };

  const guarded = new WeakSet<object>();
  const trust = (saved: SavedSelection): SavedSelection => {
    if (saved.type !== "text" || guarded.has(saved)) return saved;
    // 라이브러리는 옛 위치(abs*)가 없으면 추측하지 않는다. 되돌리는 순간에 살아 있는 글이면 감춘다.
    const next = {
      type: saved.type,
      anchor: saved.anchor,
      head: saved.head,
      get absAnchor() { return pointsToLiveText(doc, saved.anchor) ? undefined : saved.absAnchor; },
      get absHead() { return pointsToLiveText(doc, saved.head) ? undefined : saved.absHead; },
    };
    guarded.add(next);
    return next;
  };
  let held = binding.beforeTransactionSelection as SavedSelection | null;
  Object.defineProperty(binding, "beforeTransactionSelection", {
    configurable: true,
    get: () => held,
    set: (value: SavedSelection | null) => { held = value && trust(value); },
  });
}

/** 같은 글자가 이어진 곳에서만 끼어든다. 나머지는 라이브러리가 맞게 넣는다. */
function placeRepeatedText(root: Y.XmlFragment, state: EditorState | undefined) {
  const line = state && lineAt(root, state.selection.$head);
  if (!line || !state) return;
  const { $head } = state.selection;
  if (!hasOnlyText($head.parent)) return;
  const before = plainText(line);
  const after = $head.parent.textContent;
  if (before === after) return;
  const guess = simpleDiffString(before, after);
  const real = simpleDiffStringWithCursor(before, after, $head.parentOffset - Math.max(0, after.length - before.length));
  if (guess.index === real.index && guess.remove === real.remove) return;
  line.delete(real.index, real.remove);
  line.insert(real.index, real.insert);
}

function hasOnlyText(node: ProsemirrorNode) {
  let only = true;
  node.forEach((child) => { if (!child.isText) only = false; });
  return only;
}

/** 커서가 있는 글줄의 칸. 줄 구성이 화면과 다르면(줄이 막 생기거나 사라짐) 찾지 않는다. */
function lineAt(root: Y.XmlFragment, $pos: ResolvedPos): Y.XmlText | null {
  let at: Y.XmlFragment = root;
  for (let depth = 0; depth < $pos.depth; depth++) {
    if (at.length !== $pos.node(depth).childCount) return null;
    const child = at.get($pos.index(depth));
    if (!(child instanceof Y.XmlElement) || child.nodeName !== $pos.node(depth + 1).type.name) return null;
    at = child;
  }
  const text = at.length === 1 ? at.get(0) : null;
  return text instanceof Y.XmlText ? text : null;
}

function moveCaret(view: EditorView, binding: ProsemirrorBinding, anchor: Y.RelativePosition, head: Y.RelativePosition) {
  if (!pointsToLiveText(binding.doc, anchor) || !pointsToLiveText(binding.doc, head)) return;
  const from = relativePositionToAbsolutePosition(binding.doc, binding.type, anchor, binding.mapping);
  const to = relativePositionToAbsolutePosition(binding.doc, binding.type, head, binding.mapping);
  const size = view.state.doc.content.size;
  if (from === null || to === null || from > size || to > size) return;
  const { tr, doc } = view.state;
  view.dispatch(tr.setSelection(TextSelection.between(doc.resolve(from), doc.resolve(to))).setMeta("addToHistory", false));
}

function guardUndo(view: EditorView, binding: ProsemirrorBinding) {
  const manager = yUndoPluginKey.getState(view.state)?.undoManager as Y.UndoManager | undefined;
  if (!manager) return () => {};
  const { doc } = binding;
  const CARET = "moa-caret";
  let before: SavedSelection | null = null;
  const remember = (transaction: Y.Transaction) => {
    if (transaction.origin === manager) before = getRelativeSelection(binding, view.state) as SavedSelection;
  };
  const added = ({ stackItem, origin }: { stackItem: { meta: Map<unknown, unknown> }; origin: unknown }) => {
    if (origin === manager && before) stackItem.meta.set(CARET, before);
  };
  const popped = ({ stackItem }: { stackItem: { meta: Map<unknown, unknown> } }) => {
    // 라이브러리는 이미 끝난 뒤에 자리를 적어 둔다. 남겨 두면 다음에 온 상대 글에 옛 자리가 쓰인다.
    (binding as { beforeTransactionSelection: unknown }).beforeTransactionSelection = null;
    const saved = (stackItem.meta.get(CARET) ?? stackItem.meta.get(binding)) as SavedSelection | undefined;
    if (saved?.type === "text" && saved.anchor && saved.head) moveCaret(view, binding, saved.anchor, saved.head);
  };
  doc.on("beforeTransaction", remember);
  manager.on("stack-item-added", added);
  manager.on("stack-item-popped", popped);
  return () => {
    doc.off("beforeTransaction", remember);
    manager.off("stack-item-added", added);
    manager.off("stack-item-popped", popped);
  };
}

/** 상대의 변경을 반영한다. 내가 쓰던 줄이 나뉘었으면 내 글과 커서를 새 줄로 옮긴다. */
export function receiveRemote(editor: Editor, apply: () => void) {
  const binding = editor.isDestroyed ? null : (ySyncPluginKey.getState(editor.state)?.binding as ProsemirrorBinding | undefined);
  const { selection } = editor.state;
  if (!binding || !(selection instanceof TextSelection) || !selection.empty) return apply();
  const at = Y.createAbsolutePositionFromRelativePosition(
    absolutePositionToRelativePosition(selection.head, binding.type, binding.mapping), binding.doc);
  if (!(at?.type instanceof Y.XmlText)) return apply();
  const settle = watchSplit(binding.type, at.type, at.index);
  apply();
  const manager = editor.isDestroyed ? undefined : (yUndoPluginKey.getState(editor.state)?.undoManager as Y.UndoManager | undefined);
  const caret = editor.isDestroyed ? null : settle((work, part) => {
    // 굳은 옛 글자를 지우는 일은 되돌릴 것이 아니다. 내 글을 옮기는 일은 방금 친 것과 한 묶음이어야
    // 되돌리기 한 번에 함께 사라진다.
    if (part === "move" && manager?.undoStack.length) manager.lastChange = Date.now();
    binding.doc.transact(work, part === "move" ? ySyncPluginKey : "split-repair");
  });
  if (!caret) return;
  const position = Y.createRelativePositionFromTypeIndex(caret.line, caret.offset, -1);
  moveCaret(editor.view, binding, position, position);
}

/**
 * 상대 커서가 줄 맨 앞에 있으면 글자 앞쪽에 붙인다.
 *
 * 라이브러리는 늘 글자 뒤쪽에 붙인다. 빈 줄에서는 브라우저가 커서 표시 뒤에 글자를 넣는데
 * 편집기는 앞에 있어야 한다고 보고 줄을 다시 그려, 조합하던 첫 자음이 하나 더 남았다.
 */
export const PeerCaret = CollaborationCaret.extend({
  addProseMirrorPlugins() {
    const plugins = this.parent?.() ?? [];
    for (const plugin of plugins) {
      if (plugin.spec.key !== yCursorPluginKey) continue;
      const placed = new WeakMap<DecorationSet, DecorationSet>();
      plugin.props.decorations = (state: EditorState) => {
        const set = yCursorPluginKey.getState(state) as DecorationSet | undefined;
        if (!set) return set;
        let next = placed.get(set);
        if (!next) { next = caretsBeforeText(set, state.doc); placed.set(set, next); }
        return next;
      };
    }
    return plugins;
  },
});

function caretsBeforeText(set: DecorationSet, doc: ProsemirrorNode): DecorationSet {
  const carets = set.find().filter((item) => {
    const drawn = (item as unknown as { type: { toDOM?: unknown } }).type.toDOM;
    return drawn && item.from === item.to && doc.resolve(item.from).parentOffset === 0;
  });
  if (!carets.length) return set;
  // remove는 받은 배열을 비우므로 복사해서 넘긴다.
  return set.remove([...carets]).add(doc, carets.map((item) => {
    const { toDOM } = (item as unknown as { type: { toDOM: Parameters<typeof Decoration.widget>[1] } }).type;
    return Decoration.widget(item.from, toDOM, { ...item.spec, side: -1 });
  }));
}
