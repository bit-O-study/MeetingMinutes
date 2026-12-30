/**
 * 로그인 화면 그림. 로고의 바닥선처럼 뻗은 팔이 메모·할 일·대화를 받쳐 안는다.
 * 사진 대신 벡터로 그려 어느 크기에서도 선명하고, 색은 로고 토큰을 써서 다크 모드를 따라간다.
 */
export function LoginArtwork({ className }: { className?: string }) {
  return <svg viewBox="60 60 920 550" className={className} aria-hidden="true" fill="none" strokeLinecap="round" strokeLinejoin="round">
    <g stroke="var(--logo-tint)" strokeWidth="8" strokeDasharray="1 22"><path d="M215 215Q250 250 268 290" /><path d="M668 262Q672 290 676 306" /></g>
    <g transform="rotate(-9 290 400)">
      <rect x="190" y="262" width="200" height="270" rx="26" fill="var(--logo-tint)" />
      <path d="M226 262V532" stroke="var(--logo-sky)" strokeWidth="8" />
      <path d="M264 330H346M264 366H320" stroke="var(--logo-paper)" strokeWidth="14" />
    </g>
    <g transform="rotate(4 460 360)">
      <rect x="348" y="176" width="226" height="352" rx="28" fill="var(--logo-paper)" />
      <g stroke="var(--logo-a)" strokeWidth="14"><path d="M384 250L398 264L424 234" /><path d="M384 334L398 348L424 318" /></g>
      <rect x="384" y="404" width="36" height="36" rx="9" stroke="var(--logo-tint)" strokeWidth="9" />
      <path d="M454 250H536M454 334H520M454 422H536" stroke="var(--logo-tint)" strokeWidth="14" />
    </g>
    <circle cx="690" cy="428" r="76" stroke="var(--logo-a)" strokeWidth="56" />
    <g transform="rotate(-14 160 160)"><rect x="112" y="112" width="100" height="100" rx="18" fill="var(--logo-a)" /><path d="M138 150H186M138 176H168" stroke="var(--logo-paper)" strokeWidth="11" /></g>
    <path d="M640 96H804Q832 96 832 124V194Q832 222 804 222H712L672 256V222H640Q612 222 612 194V124Q612 96 640 96Z" fill="var(--logo-paper)" />
    <g fill="var(--logo-mo)"><circle cx="672" cy="159" r="13" /><circle cx="722" cy="159" r="13" /><circle cx="772" cy="159" r="13" /></g>
    <path d="M150 566H716Q826 566 850 478" stroke="var(--logo-mo)" strokeWidth="56" />
    <path d="M905 300H957V574Q957 594 937 594H925Q905 594 905 574Z" fill="var(--logo-a)" />
    <path d="M905 300L924 246Q931 230 938 246L957 300Z" fill="var(--logo-paper)" />
    <path d="M918 263L924 246Q931 230 938 246L944 263Z" fill="var(--logo-mo)" />
  </svg>;
}
