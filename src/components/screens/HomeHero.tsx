import Image from "next/image";
import Link from "@/components/PendingLink";
import { ChevronRight } from "lucide-react";
import styles from "./Dashboard.module.css";
export function HomeHero({ href }: { href?: string }) { return (
    <section className={styles.hero} aria-label="나의 작은 기록 공간">
      <Image src="/images/study-still-life.webp" alt="" fill loading="eager" sizes="(max-width: 767px) 100vw, 1100px" className={styles.heroImage} />
      <div className={styles.heroCopy}><small>나의 작은 기록 공간</small><h2>오늘의 생각이<br />내일의 시작이 돼요.</h2><p>함께 나눈 이야기와 할 일을<br />차곡차곡 모아보세요.</p>
        <Link href={href ?? "/spaces/new"} className={styles.heroAction}>{href ? "기록 이어가기" : "첫 프로젝트 만들기"}<ChevronRight size={16} /></Link>
      </div>
    </section>
); }
