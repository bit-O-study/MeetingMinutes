import { LogoMark } from "./Logo";
import styles from "./BrandLoading.module.css";

/** 큰 이미지를 기다리지 않고 로고와 작은 일정 카드로 바로 로딩 상태를 보여 준다. */
export function BrandLoading() {
  return <span className={styles.loading} aria-hidden="true"><span className={styles.art}><span className={styles.card}/><span className={styles.card}/><LogoMark size={56} className={styles.mark}/></span><strong>모아</strong><span className={styles.dots}><i/><i/><i/></span></span>;
}
