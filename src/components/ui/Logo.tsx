/** 네 방향의 꽃잎이 가운데 기록 공간으로 모이는 모양을 모든 브랜드 화면에서 공유한다. */
export const APP_NAME = "모아";
export function LogoMark({ size = 28, className }: { size?: number; className?: string }) {
  return <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden="true" className={className}>
    <path fill="var(--accent)" fillRule="evenodd" d="M20 2c6 0 9 4 9 9 5 0 9 3 9 9s-4 9-9 9c0 5-3 9-9 9s-9-4-9-9c-5 0-9-3-9-9s4-9 9-9c0-5 3-9 9-9Zm-4 14v8h8v-8h-8Z" />
  </svg>;
}
export function Logo({ size = 24, className }: { size?: number; className?: string }) {
  return <span className={"inline-flex items-center gap-2 " + (className ?? "")}><LogoMark size={size} /><span className="text-base font-bold tracking-tight">{APP_NAME}</span></span>;
}
