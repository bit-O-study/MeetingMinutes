import Image from "next/image";
import type { Profile } from "@/lib/profile-input";
import styles from "./Account.module.css";

export function ProfileAvatar({ profile, large = false }: { profile: Pick<Profile, "image" | "name" | "tone">; large?: boolean }) {
  return <span className={`${styles.avatar} ${styles[profile.tone]} ${large ? styles.large : ""}`}>
    {/* 프로필은 서버에서 정규화한 작은 데이터 이미지 또는 기존 계정 사진이다. */}
    {profile.image ? <Image unoptimized src={profile.image} alt="프로필 사진" width={large ? 84 : 66} height={large ? 84 : 66} /> : (Array.from(profile.name.trim())[0] || "나")}
  </span>;
}
