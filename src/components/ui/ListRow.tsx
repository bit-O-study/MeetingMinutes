import Link from "@/components/PendingLink";
import { cn } from "@/lib/utils";

/**
 * 목록의 공통 모양. 할 일·이슈·노트·알림이 같은 높이와 같은 정렬을 쓴다.
 * 왼쪽(leading) · 제목과 부가 정보 · 오른쪽(trailing) 순서다.
 */
export function ListBox({ children, className }: { children: React.ReactNode; className?: string }) {
  return <ul className={cn("overflow-hidden rounded-[var(--radius-panel)] border border-line bg-surface", className)}>{children}</ul>;
}

const ROW = "flex min-h-11 min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-0.5 py-2";

export function ListRow({
  href,
  leading,
  title,
  sub,
  trailing,
  busy,
}: {
  /** 있으면 본문 전체가 링크다. 행 안에 다른 조작이 있으면 비워 두고 sub 에 링크를 넣는다. */
  href?: string;
  leading?: React.ReactNode;
  title: React.ReactNode;
  sub?: React.ReactNode;
  trailing?: React.ReactNode;
  busy?: boolean;
}) {
  const body = (
    <>
      <span className="flex min-w-0 flex-1 basis-48 flex-col">
        <span className="min-w-0 break-words text-[13px] font-medium text-ink">{title}</span>
        {sub && <span className="min-w-0 text-xs text-ink-3">{sub}</span>}
      </span>
      {trailing && <span className="flex min-w-0 flex-wrap items-center gap-2 text-xs text-ink-3">{trailing}</span>}
    </>
  );
  return (
    <li className="flex min-w-0 items-center gap-1 border-t border-line px-3 first:border-t-0" aria-busy={busy}>
      {leading}
      {href ? (
        <Link href={href} className={cn(ROW, "-mx-3 px-3 hover:bg-surface-2 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent", leading && "ml-0 pl-1")}>
          {body}
        </Link>
      ) : (
        <div className={ROW}>{body}</div>
      )}
    </li>
  );
}
