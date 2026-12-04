"use client";
import Link from "@/components/PendingLink";
import { useState, useTransition } from "react";
import { buttonClass } from "@/components/ui/Button";
import { withdrawAccount } from "@/lib/actions/profile";
import styles from "./Account.module.css";

export function WithdrawForm({ blocked }: { blocked: boolean }) {
  const [agree, setAgree] = useState(false), [word, setWord] = useState(""), [error, setError] = useState("");
  const [pending, startTransition] = useTransition();
  return <form onSubmit={event => {
    event.preventDefault(); if (blocked || pending) return;
    const form = new FormData(event.currentTarget); setError("");
    startTransition(async () => { try { const result = await withdrawAccount(form); if (!result.ok) setError(result.error); } catch { setError("탈퇴 요청을 처리하지 못했어요. 잠시 후 다시 시도해 주세요."); } });
  }}><fieldset disabled={blocked || pending}>
    <label className={styles.acknowledge}><input type="checkbox" name="agree" checked={agree} onChange={e => setAgree(e.target.checked)} required /><span>안내를 확인했으며 회원탈퇴를 진행할게요.</span></label>
    <div className={styles.field}><label htmlFor="withdraw-password">현재 비밀번호</label><input id="withdraw-password" type="password" name="password" autoComplete="current-password" required minLength={12} maxLength={128} /></div>
    <div className={styles.field}><label htmlFor="withdraw-word">확인을 위해 ‘탈퇴’를 입력해 주세요</label><input id="withdraw-word" name="confirmation" value={word} onChange={e => setWord(e.target.value)} autoComplete="off" pattern="탈퇴" required placeholder="탈퇴" /></div>
    <p role="alert" className={styles.error}>{error}</p>
    <div className={styles.actions}><Link href="/settings" className={buttonClass("ghost")}>계속 이용하기</Link><button className={buttonClass("danger")} disabled={!agree || word !== "탈퇴" || blocked || pending}>{pending ? "처리 중…" : "회원탈퇴"}</button></div>
  </fieldset></form>;
}
