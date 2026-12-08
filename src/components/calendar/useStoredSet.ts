"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";
import { createPreferenceStore } from "@/lib/browser-preferences";

const listeners = new Set<() => void>();
const preferences = createPreferenceStore(() => window.localStorage);

function subscribe(callback: () => void) {
  listeners.add(callback);
  window.addEventListener("storage", callback);
  return () => {
    listeners.delete(callback);
    window.removeEventListener("storage", callback);
  };
}

function read(key: string): string {
  return preferences.read(key);
}

/**
 * 브라우저에 기억해 두는 문자열 집합(예: 꺼 둔 레이어).
 * 서버 렌더에서는 항상 비어 있고(모두 켜짐), 하이드레이션 뒤에 저장된 값으로 바뀐다.
 * 저장소를 못 쓰는 환경(사생활 보호 모드 등)에서는 조용히 기본값으로 동작한다.
 */
export function useStoredSet(key: string): [ReadonlySet<string>, (id: string) => void] {
  const raw = useSyncExternalStore(subscribe, () => read(key), () => "");
  const set = useMemo(() => new Set(raw ? raw.split(",") : []), [raw]);
  const toggle = useCallback(
    (id: string) => {
      const next = new Set(read(key).split(",").filter(Boolean));
      if (next.has(id)) next.delete(id);
      else next.add(id);
      preferences.write(key, [...next].join(","));
      listeners.forEach((listener) => listener());
    },
    [key],
  );
  return [set, toggle];
}
