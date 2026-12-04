import Link from "@/components/PendingLink";
import { CircleAlert } from "lucide-react";
import { PageHeader } from "@/components/ui/PageHeader";
import { WithdrawForm } from "@/components/screens/WithdrawForm";
import styles from "@/components/screens/Account.module.css";
import { myOwnedSpaces } from "@/lib/profile-data";

export default async function WithdrawPage() {
  const owned = await myOwnedSpaces();
  return <div className="workspace-page"><Link href="/settings" className="text-xs text-ink-2">← 설정</Link><PageHeader title="회원탈퇴"><p className="page-description">진행하기 전에 한 번 더 확인해 주세요.</p></PageHeader><div className={styles.page}>
    <section className={`${styles.card} ${styles.notice}`}><CircleAlert size={28} /><h2>이 계정의 이용을 종료할까요?</h2><ul><li>이메일·사진·프로필과 모든 로그인 세션이 삭제됩니다.</li><li>개인 일정·할 일·시간표·폴더·즐겨찾기와 직접 만든 일정 투표가 삭제됩니다.</li><li>공유 노트·댓글·대화·파일은 공동 기록으로 남고, 작성자 이름은 ‘탈퇴한 사용자’로 표시됩니다.</li><li>이 작업은 되돌릴 수 없어요. 필요한 개인 기록은 먼저 확인해 주세요.</li></ul></section>
    {owned.length > 0 && <section className={`${styles.owned} mt-5`} aria-label="소유 중인 프로젝트"><p>소유 중인 프로젝트가 있어요. 멤버·설정에서 소유권을 넘기거나 프로젝트를 삭제한 뒤 탈퇴할 수 있습니다.</p>{owned.map(space => <Link href={`/s/${space.id}?tab=members`} key={space.id}>{space.name}<span aria-hidden="true">→</span></Link>)}</section>}
    <WithdrawForm blocked={owned.length > 0} />
  </div></div>;
}
