import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";
import type * as Yjs from "yjs";
import { plainText, rememberLine, textLines, watchSplit } from "./split-repair";

const Y = createRequire(import.meta.url)("yjs") as typeof Yjs;
type Doc = Yjs.Doc;

const rootOf = (doc: Doc) => doc.getXmlFragment("default");
const show = (doc: Doc) => textLines(rootOf(doc)).map(plainText);
const send = (from: Doc, to: Doc) => Y.applyUpdate(to, Y.encodeStateAsUpdate(from, Y.encodeStateVector(to)));
const copy = (from: Doc) => { const doc = new Y.Doc(); send(from, doc); return doc; };

function start(value: string) {
  const doc = new Y.Doc();
  const p = new Y.XmlElement("paragraph");
  rootOf(doc).insert(0, [p]);
  p.insert(0, [new Y.XmlText(value)]);
  return doc;
}

function split(doc: Doc, at: number, extra: (created: Yjs.XmlText) => void = () => {}) {
  const line = textLines(rootOf(doc))[0];
  const tail = plainText(line).slice(at);
  doc.transact(() => {
    line.delete(at, tail.length);
    const q = new Y.XmlElement("paragraph");
    rootOf(doc).insert(1, [q]);
    q.insert(0, [new Y.XmlText(tail)]);
  });
  extra(textLines(rootOf(doc))[1]);
}

function type(doc: Doc, at: number, remove: number, value: string) {
  const line = textLines(rootOf(doc))[0];
  doc.transact(() => { line.delete(at, remove); line.insert(at, value); });
  rememberLine(line);
}

function receive(from: Doc, to: Doc, caret: number) {
  const settle = watchSplit(rootOf(to), textLines(rootOf(to))[0], caret);
  send(from, to);
  return settle((work) => to.transact(work));
}

test("조합 중에 나뉘면 내 글자가 새 줄로 옮겨 가고 두 화면이 같다", () => {
  const mine = start("가나다라");
  type(mine, 4, 0, "안");
  type(mine, 5, 0, "녀");
  const peer = copy(mine);
  split(peer, 2);
  type(mine, 5, 1, "녕");
  type(mine, 6, 0, "하세요");
  const caret = receive(peer, mine, 9);
  send(mine, peer);
  assert.deepEqual(show(mine), ["가나", "다라안녕하세요"]);
  assert.deepEqual(show(peer), show(mine));
  assert.equal(caret?.offset, 7);
});

test("상대가 새 줄에 이어 친 글자는 지우지 않는다", () => {
  for (const [put, expected] of [[(t: Yjs.XmlText) => t.insert(t.length, "!"), "다라안녕하!"], [(t: Yjs.XmlText) => t.insert(0, "앞"), "앞다라안녕하"]] as const) {
    for (const half of ["", "녀"]) {
      const mine = start("가나다라");
      type(mine, 4, 0, "안");
      if (half) type(mine, 5, 0, half);
      const peer = copy(mine);
      split(peer, 2, put);
      type(mine, 5, half.length, "녕하");
      receive(peer, mine, 7);
      assert.deepEqual(show(mine), ["가나", expected]);
    }
  }
});

test("세 명이 같은 줄에 있어도 글자는 친 사람만 옮긴다", () => {
  const mine = start("가나다라");
  const idle = copy(mine);
  const peer = copy(mine);
  type(mine, 4, 0, "QRS");
  send(mine, idle);
  split(peer, 2);
  const follow = receive(peer, idle, 4);
  receive(peer, mine, 7);
  for (const [a, b] of [[mine, idle], [idle, mine], [mine, peer], [idle, peer]]) send(a, b);
  for (const doc of [mine, idle, peer]) assert.deepEqual(show(doc), ["가나", "다라QRS"]);
  assert.equal(follow?.offset, 2);
});

test("줄 가운데에 치던 글자도 제자리로 간다", () => {
  const mine = start("가나다라");
  const peer = copy(mine);
  type(mine, 3, 0, "녕");
  split(peer, 1);
  const caret = receive(peer, mine, 4);
  assert.deepEqual(show(mine), ["가", "나다녕라"]);
  assert.equal(caret?.offset, 3);
});

test("나누기가 아니면 손대지 않는다", () => {
  const mine = start("가나다라");
  const peer = copy(mine);
  type(mine, 4, 0, "하하");
  const p = textLines(rootOf(peer))[0];
  p.delete(2, 2);
  const q = new Y.XmlElement("paragraph");
  rootOf(peer).insert(1, [q]);
  q.insert(0, [new Y.XmlText("전혀 다른 글")]);
  assert.equal(receive(peer, mine, 6), null);
  assert.deepEqual(show(mine), ["가나하하", "전혀 다른 글"]);
});
