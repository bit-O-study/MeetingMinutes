"use client";

import Link from "@/components/PendingLink";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { buttonClass } from "@/components/ui/Button";
import { updateProfile } from "@/lib/actions/profile";
import { profileInput, type Profile } from "@/lib/profile-input";
import { ProfileAvatar } from "./ProfileAvatar";
import styles from "./Account.module.css";

export function ProfileForm({ profile }: { profile: Profile }) {
  const router = useRouter();
  const [name, setName] = useState(profile.name), [bio, setBio] = useState(profile.bio), [tone, setTone] = useState(profile.tone);
  const [photo, setPhoto] = useState<Blob | null>(null), [image, setImage] = useState(profile.image);
  const [operation, setOperation] = useState("keep"), [error, setError] = useState("");
  const [converting, setConverting] = useState(false), [pending, startTransition] = useTransition();
  async function selectPhoto(file: File | undefined) {
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 3 * 1024 * 1024) { setError("3MB 이하의 JPG, PNG, WebP 사진을 선택해 주세요."); return; }
    setConverting(true); setError("");
    try {
      const bitmap = await createImageBitmap(file);
      const canvas = document.createElement("canvas"); canvas.width = canvas.height = 256;
      const context = canvas.getContext("2d");
      if (!context) { bitmap.close(); throw new Error(); }
      const side = Math.min(bitmap.width, bitmap.height);
      context.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, 256, 256); bitmap.close();
      const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/webp", 0.85));
      if (!blob || blob.size > 220_000) throw new Error();
      setPhoto(blob); setImage(canvas.toDataURL("image/webp", 0.85)); setOperation("replace");
    } catch { setError("사진을 읽지 못했어요. 다른 사진을 선택해 주세요."); }
    finally { setConverting(false); }
  }
  return <form className={`${styles.form} ${styles.card}`} onSubmit={event => {
    event.preventDefault(); setError("");
    const parsed = profileInput.safeParse({ nickname: name, bio, tone, version: profile.version });
    if (!parsed.success) { setError(parsed.error.issues[0].message); return; }
    const data = new FormData();
    for (const [key, value] of Object.entries(parsed.data)) data.set(key, String(value));
    data.set("photoOperation", operation); if (photo && operation === "replace") data.set("photo", photo, "profile.webp");
    startTransition(async () => {
      try { const result = await updateProfile(data); if (!result.ok) { setError(result.error); return; } router.push("/settings?updated=1"); router.refresh(); }
      catch { setError("프로필을 변경하지 못했어요. 연결을 확인하고 다시 시도해 주세요."); }
    });
  }}>
    <fieldset disabled={pending || converting}>
      <div className={styles.photo}><ProfileAvatar large profile={{ name, image, tone }} /><label>사진 변경<input aria-label="프로필 사진" type="file" accept="image/jpeg,image/png,image/webp" onChange={e => void selectPhoto(e.target.files?.[0])} /></label><p>{converting ? "사진을 준비하고 있어요…" : "JPG, PNG, WebP · 최대 3MB"}</p>{image && <button type="button" onClick={() => { setPhoto(null); setImage(null); setOperation("remove"); }}>사진 삭제</button>}</div>
      <fieldset className={styles.colors}><legend>프로필 색상</legend>{([["lavender", "라벤더"], ["sage", "세이지"], ["peach", "피치"]] as const).map(([value, label]) => <label key={value}><input type="radio" name="tone" checked={tone === value} onChange={() => setTone(value)} /><span className={styles[value]}>{label}</span></label>)}</fieldset>
      <div className={styles.field}><label htmlFor="nickname">닉네임</label><input id="nickname" autoComplete="nickname" required minLength={2} maxLength={20} value={name} onChange={e => setName(e.target.value)} aria-describedby="nickname-help" /><p id="nickname-help">2~20자 · 노트, 댓글, 참여자 목록에 표시할 이름이에요.</p></div>
      <div className={styles.field}><label htmlFor="bio">한 줄 소개 <span className="font-normal text-ink-3">선택</span></label><textarea id="bio" rows={3} maxLength={80} value={bio} onChange={e => setBio(e.target.value)} /><p>최대 80자</p></div>
      <p role="alert" className={styles.error}>{error}</p>
      <div className={styles.actions}><Link href="/settings" className={buttonClass("ghost")}>취소</Link><button type="submit" className={buttonClass()}>{pending ? "적용 중…" : "변경 내용 적용"}</button></div>
    </fieldset>
  </form>;
}
