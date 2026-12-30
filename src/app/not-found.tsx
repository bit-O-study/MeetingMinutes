import Link from "next/link";
import { Logo } from "@/components/ui/Logo";

/** 없는 주소. 없으면 Next의 영어 기본 화면이 뜨고 돌아갈 길이 없다. */
export default function NotFound() {
  return (
    <main className="flex min-h-dvh flex-1 flex-col items-center justify-center gap-3 px-6 py-20 text-center">
      <Logo size={40} />
      <h1 className="mt-4 text-lg font-bold text-ink">찾을 수 없는 주소입니다</h1>
      <p className="max-w-xs text-sm leading-relaxed text-ink-2">주소가 바뀌었거나 잘못 적힌 것 같아요.</p>
      <Link href="/" className="mt-2 inline-flex min-h-11 items-center rounded-lg bg-accent px-5 text-sm font-medium text-on-accent">홈으로</Link>
    </main>
  );
}
