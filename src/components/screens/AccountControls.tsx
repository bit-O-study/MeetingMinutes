"use client";
import { useRef, useSyncExternalStore } from "react";
import { buttonClass } from "@/components/ui/Button";
import { ActionSubmit } from "./ActionSubmit";
import styles from "./Account.module.css";

function subscribe(callback: () => void) { window.addEventListener("moa-theme", callback); window.addEventListener("storage", callback); return () => { window.removeEventListener("moa-theme", callback); window.removeEventListener("storage", callback); }; }
function themeSnapshot() { try { return localStorage.getItem("moa:theme") ?? "system"; } catch { return document.documentElement.dataset.theme ?? "system"; } }
export function ThemePreference() {
  const theme = useSyncExternalStore(subscribe, themeSnapshot, () => "system");
  return <div className={styles.themes} role="group" aria-label="화면 모드">{([["system", "시스템"], ["light", "라이트"], ["dark", "다크"]] as const).map(([value, label]) => <button key={value} type="button" aria-pressed={theme === value} onClick={() => { document.documentElement.dataset.theme = value; try { localStorage.setItem("moa:theme", value); } catch {} window.dispatchEvent(new Event("moa-theme")); }}>{label}</button>)}</div>;
}
export function LogoutControl({ action }: { action: () => Promise<void> }) {
  const dialog = useRef<HTMLDialogElement>(null);
  return <><button type="button" className={`${buttonClass("ghost")} ${styles.logout}`} onClick={() => dialog.current?.showModal()}>로그아웃</button><dialog className={styles.dialog} ref={dialog} aria-labelledby="logout-title"><h2 id="logout-title">로그아웃할까요?</h2><p>다시 로그인하면 기록을 이어서 볼 수 있어요.</p><form action={action} className={styles.actions}><button type="button" className={buttonClass("ghost")} onClick={() => dialog.current?.close()}>취소</button><ActionSubmit>로그아웃</ActionSubmit></form></dialog></>;
}
