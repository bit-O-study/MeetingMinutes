import Link from "@/components/PendingLink";
import { cn } from "@/lib/utils";

/** 일정과 투표는 같은 일의 두 단계라 서로 바로 오갈 수 있게 한다. */
export function ScheduleSwitch({ current }: { current: "calendar" | "polls" }) {
  const items = [
    { id: "calendar", href: "/calendar", label: "캘린더" },
    { id: "polls", href: "/polls", label: "투표" },
  ] as const;
  return (
    <nav aria-label="일정 종류" className="inline-flex shrink-0 rounded-lg bg-surface-2 p-0.5">
      {items.map((item) => (
        <Link
          key={item.id}
          href={item.href}
          aria-current={current === item.id ? "page" : undefined}
          className={cn(
            "inline-flex min-h-8 items-center rounded-md px-3 text-[13px] font-medium pointer-coarse:min-h-10",
            current === item.id ? "bg-surface text-ink" : "text-ink-3 hover:text-ink",
          )}
        >
          {item.label}
        </Link>
      ))}
    </nav>
  );
}
