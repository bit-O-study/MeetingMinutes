import { Extension } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { ySyncPluginKey, yCursorPluginKey, type ProsemirrorBinding } from "@tiptap/y-tiptap";
import type * as Y from "yjs";

import type { RemoteGate } from "@/lib/collab/remote-gate";
import { addTextSlots, pointsToLiveText } from "@/lib/collab/text-slots";

type SavedSelection = {
  type: string;
  anchor: Y.RelativePosition | null;
  head: Y.RelativePosition | null;
  absAnchor?: number;
  absHead?: number;
};

/**
 * 편집기 라이브러리(@tiptap/y-tiptap)의 공동 편집 동작을 세 곳에서 바로잡는다.
 *
 * 1. 새 줄을 만들면 글 담는 칸도 함께 만든다(text-slots.ts).
 * 2. 상대가 글을 바꾼 뒤 내 커서를 되돌릴 때, 정확한 자리를 알면 추측하지 않게 한다.
 *    라이브러리는 줄의 글이 바뀌기만 해도 자리를 못 믿고 "비슷한 줄"을 찾아 옮긴다.
 *    빈 줄이나 같은 글의 줄이 여럿이면 커서가 다른 줄로 튀어 글이 엉뚱한 곳에 들어갔다.
 * 3. 한글 조합 중에는 커서 표시를 다시 그리지 않는다. 표시가 조합 중인 글자 옆에서
 *    움직이면 브라우저가 조합을 끊고 첫 자음을 하나 더 남긴다('ㅇ안녕').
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
        if (binding) guardBinding(binding);
        return {};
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
      changed(node);
      addTextSlots(type, doc.clientID);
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
