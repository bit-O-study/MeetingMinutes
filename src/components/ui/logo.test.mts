import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (p: string) => readFileSync(new URL(`../../../${p}`, import.meta.url), "utf8");
const android = (p: string) => read(`android/app/src/main/res/${p}`);
const SHAPES = ["M51 100V135", "M27 141H112Q126 141 130 130", "M157 48V141M157 92H176"];

test("웹 로고·탭 아이콘·안드로이드 아이콘이 같은 '모아' 도형을 쓴다", () => {
  const logo = read("src/components/ui/Logo.tsx");
  const icon = read("src/app/icon.svg");
  // 안드로이드는 쉼표로 좌표를 끊는다. 빈칸과 쉼표 차이만 지우고 비교한다.
  const plain = (s: string) => s.replace(/[\s,]+/g, "");
  const foreground = plain(android("drawable/ic_moa_foreground.xml"));
  for (const d of SHAPES) {
    assert.ok(logo.includes(d), `Logo.tsx: ${d}`);
    assert.ok(icon.includes(d), `icon.svg: ${d}`);
    assert.ok(foreground.includes(plain(d)), `ic_moa_foreground.xml: ${d}`);
  }
});

test("탭 아이콘과 안드로이드 아이콘의 색이 같다", () => {
  const icon = read("src/app/icon.svg");
  const colors = [...android("values/colors.xml").matchAll(/>(#[0-9A-F]{6})</g)].map((m) => m[1]);
  assert.equal(colors.length, 3);
  for (const c of colors) assert.ok(icon.includes(c), c);
});

test("로고 색은 라이트와 다크(시스템·직접 선택)에 모두 있다", () => {
  const css = read("src/app/globals.css");
  for (const v of ["--logo-mo:", "--logo-a:"]) assert.equal(css.split(v).length - 1, 3, v);
});

test("앱 이름은 한글 '모아'", () => {
  assert.match(android("values/strings.xml"), /name="app_name">모아</);
});

test("로그인 그림은 로고 색 토큰만 쓴다 — 다크 모드에서도 같이 바뀌게", () => {
  const art = read("src/components/screens/LoginArtwork.tsx");
  assert.doesNotMatch(art, /#[0-9a-f]{3,8}\b|rgb\(/i);
  const css = read("src/app/globals.css");
  for (const m of new Set(art.match(/--logo-[a-z]+/g))) assert.equal(css.split(`${m}:`).length - 1, 3, m);
});
