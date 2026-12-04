import Link from "@/components/PendingLink";
import { ChevronRight, Mail, Paintbrush, UserRound } from "lucide-react";
import { PageHeader } from "@/components/ui/PageHeader";
import { LogoutControl, ThemePreference } from "@/components/screens/AccountControls";
import { ProfileAvatar } from "@/components/screens/ProfileAvatar";
import styles from "@/components/screens/Account.module.css";
import { signOut } from "@/lib/auth";
import { myProfile } from "@/lib/profile-data";

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ updated?: string }> }) {
  const [profile, query] = await Promise.all([myProfile(), searchParams]);
  return <div className="workspace-page"><PageHeader title="설정"><p className="page-description">나답게 쓰는 모아, 편하게 관리하세요.</p></PageHeader><div className={styles.page}>
    {query.updated === "1" && <p role="status" className={`${styles.success} mb-5`}>프로필을 변경했어요.</p>}
    <Link href="/settings/profile" className={`${styles.summary} ${styles.card}`}><ProfileAvatar profile={profile} /><div><h2>{profile.name}</h2><p>{profile.bio || "나를 소개하는 한 줄을 남겨보세요."}</p><small>프로필 수정 →</small></div></Link>
    <h2 className={styles.label}>계정</h2><div className={`${styles.rows} ${styles.card}`}><div className={styles.row}><Mail size={19} /><div><b>이메일</b><small>{profile.email}</small></div><span className="rounded-md bg-ok-soft px-2 py-1 text-xs text-ok">로그인 중</span></div><Link href="/settings/profile" className={styles.row}><UserRound size={19} /><div><b>닉네임·프로필 수정</b><small>함께하는 사람들에게 보여줄 내 모습</small></div><ChevronRight size={17} /></Link></div>
    <h2 className={styles.label}>화면 설정</h2><div className={`${styles.rows} ${styles.card}`}><div className={styles.row}><Paintbrush size={19} /><div><b>화면 모드</b><small>편안하게 읽을 수 있는 화면을 선택하세요.</small></div></div><ThemePreference /></div>
    <LogoutControl action={async () => { "use server"; await signOut({ redirectTo: "/login" }); }} /><p className={styles.withdrawLink}><Link href="/settings/withdraw">회원탈퇴</Link></p>
  </div></div>;
}
