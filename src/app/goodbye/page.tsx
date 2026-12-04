import { Check } from "lucide-react";
import { ButtonLink } from "@/components/ui/Button";
import styles from "@/components/screens/Account.module.css";

export default function GoodbyePage() {
  return <main className={styles.goodbye}><span className="mx-auto grid size-16 place-items-center rounded-2xl bg-ok-soft text-ok"><Check size={28} /></span><h1>탈퇴가 완료되었어요</h1><p>모아와 함께해 주셔서 감사합니다.<br />언제든 새로운 기록으로 다시 만나요.</p><ButtonLink href="/login">로그인 화면으로</ButtonLink></main>;
}
