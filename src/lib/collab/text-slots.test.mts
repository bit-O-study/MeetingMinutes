import assert from "node:assert/strict";
import { test } from "node:test";
import { createRequire } from "node:module";
import type * as Yjs from "yjs";
import { addTextSlots, pointsToLiveText, repairTextSlots, stableClientId } from "./text-slots";

// .mts는 yjs의 ESM 사본을, 검사할 .ts는 CJS 사본을 불러온다. 종류 비교가 어긋나지 않게 같은 것을 쓴다.
const Y = createRequire(import.meta.url)("yjs") as typeof Yjs;

const sync = (a: Yjs.Doc, b: Yjs.Doc) => {
  Y.applyUpdate(a, Y.encodeStateAsUpdate(b));
  Y.applyUpdate(b, Y.encodeStateAsUpdate(a));
};

test("빈 글줄에만 칸을 하나 만들고 다시 불러도 늘지 않는다", () => {
  const doc = new Y.Doc();
  const root = doc.getXmlFragment("default");
  const item = new Y.XmlElement("taskItem");
  item.insert(0, [new Y.XmlElement("paragraph")]);
  root.insert(0, [new Y.XmlElement("heading"), new Y.XmlElement("horizontalRule"), item]);
  assert.equal(addTextSlots(root), 2);
  assert.equal(addTextSlots(root), 0);
});

test("남이 만든 줄에는 칸을 만들지 않는다", () => {
  const a = new Y.Doc();
  const b = new Y.Doc();
  a.getXmlFragment("default").insert(0, [new Y.XmlElement("paragraph")]);
  sync(a, b);
  assert.equal(addTextSlots(b.getXmlFragment("default"), b.clientID), 0);
  assert.equal(addTextSlots(a.getXmlFragment("default"), a.clientID), 1);
});

test("서버가 같은 저장본을 두 번 열어도 칸은 하나다", () => {
  const saved = new Y.Doc();
  saved.getXmlFragment("default").insert(0, [new Y.XmlElement("paragraph")]);
  const state = Y.encodeStateAsUpdate(saved);
  const open = () => {
    const doc = new Y.Doc();
    const own = doc.clientID;
    Y.applyUpdate(doc, state);
    repairTextSlots(doc, "default", stableClientId("slots:n"), "db");
    assert.equal(doc.clientID, own);
    return doc;
  };
  const first = open();
  const second = open();
  sync(first, second);
  assert.equal((first.getXmlFragment("default").get(0) as Yjs.XmlElement).length, 1);
});

test("지워진 줄을 가리키는 자리는 믿지 않는다", () => {
  const doc = new Y.Doc();
  const root = doc.getXmlFragment("default");
  const line = new Y.XmlElement("paragraph");
  root.insert(0, [line]);
  const text = new Y.XmlText("가나");
  line.insert(0, [text]);
  const at = Y.createRelativePositionFromTypeIndex(text, 1, -1);
  assert.equal(pointsToLiveText(doc, at), true);
  root.delete(0, 1);
  assert.equal(pointsToLiveText(doc, at), false);
  assert.equal(pointsToLiveText(doc, null), false);
});
