/**
 * 한글 '모아' 로고. 남색 '모'의 바닥선이 팔처럼 뻗어 '아'를 받쳐 안는다(흩어진 기록을 한곳에 모은다는 뜻).
 * 도형은 src/app/icon.svg 와 안드로이드 ic_moa_foreground.xml 에도 있다. 고치면 세 곳을 같이 고친다(logo.test.mts 가 확인).
 */
export const APP_NAME = "모아";
/** 글자 여백을 뺀 가로:세로 비율(viewBox 169:113). */
const RATIO = 169 / 113;

/** 옆에 다른 글이 있을 때 쓰는 장식용. size 는 높이(px). */
export function LogoMark({ size = 28, className }: { size?: number; className?: string }) {
  return <svg width={Math.round(size * RATIO)} height={size} viewBox="17 38 169 113" fill="none" strokeWidth="18" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={"shrink-0 " + (className ?? "")}>
    <g stroke="var(--logo-mo)"><rect x="27" y="52" width="48" height="48" rx="9" /><path d="M51 100V135" /><path d="M27 141H112Q126 141 130 130" /></g>
    <g stroke="var(--logo-a)"><circle cx="115" cy="86" r="19" /><path d="M157 48V141M157 92H176" /></g>
  </svg>;
}

/** 이름까지 읽어 주는 로고. 그림이 곧 글자라 옆에 이름을 따로 쓰지 않는다. */
export function Logo({ size = 30, className }: { size?: number; className?: string }) {
  return <span role="img" aria-label={APP_NAME} className={"inline-flex items-center " + (className ?? "")}><LogoMark size={size} /></span>;
}
