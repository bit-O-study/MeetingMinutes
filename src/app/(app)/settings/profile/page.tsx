import Link from "@/components/PendingLink";
import { ProfileForm } from "@/components/screens/ProfileForm";
import { PageHeader } from "@/components/ui/PageHeader";
import styles from "@/components/screens/Account.module.css";
import { myProfile } from "@/lib/profile-data";

export default async function ProfilePage() {
  const profile = await myProfile();
  return <div className="workspace-page"><Link href="/settings" className="text-xs text-ink-2">← 설정</Link><PageHeader title="프로필 수정"><p className="page-description">함께 기록하는 사람들에게 나를 소개해 보세요.</p></PageHeader><div className={styles.page}><ProfileForm profile={profile} /></div></div>;
}
