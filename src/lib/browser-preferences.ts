/** 저장소가 차단돼도 이번 탭의 필터 선택은 유지한다. 이후 저장소 접근이 복구되면 다시 동기화한다. */
export function createPreferenceStore(storage: () => Pick<Storage, "getItem" | "setItem">) {
  const fallback = new Map<string, string>();
  const unsaved = new Set<string>();
  return {
    read(key: string): string {
      try {
        const target = storage();
        if (unsaved.has(key)) {
          target.setItem(key, fallback.get(key) ?? "");
          unsaved.delete(key);
        }
        const value = target.getItem(key) ?? "";
        fallback.set(key, value);
        return value;
      } catch { return fallback.get(key) ?? ""; }
    },
    write(key: string, value: string) {
      fallback.set(key, value);
      try { storage().setItem(key, value); unsaved.delete(key); }
      catch { unsaved.add(key); }
    },
  };
}
