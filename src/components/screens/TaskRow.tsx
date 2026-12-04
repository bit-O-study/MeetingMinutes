"use client";

import Link from "@/components/PendingLink";
import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { DueBadge } from "@/components/ui/Badge";
import { ListRow } from "@/components/ui/ListRow";
import { toggleTask } from "@/lib/actions/tasks";
import { cn } from "@/lib/utils";

export type TaskRowData = {
  id: string;
  body: string;
  noteId: string;
  spaceId: string;
  noteTitle: string;
  spaceName?: string;
  dueDate: string | null;
  done: boolean;
  overdue: boolean;
};

export function TaskRow({ task, today }: { task: TaskRowData; today: string }) {
  const router = useRouter();
  const errorId = useId();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState(false);

  function toggle() {
    setError(false);
    startTransition(async () => {
      try {
        // 목표 상태를 보낸다. 새로고침 전 화면 기준으로 두 번 눌려도 같은 결과가 된다.
        await toggleTask(task.id, !task.done);
        // 홈과 스페이스에서도 같은 레코드를 다시 읽어 완료 항목을 맞춘다.
        router.refresh();
      } catch {
        setError(true);
      }
    });
  }

  return (
    <ListRow
      busy={pending}
      leading={
        <label className="flex min-h-11 min-w-9 shrink-0 cursor-pointer items-center justify-center pointer-coarse:min-w-11">
          <input type="checkbox" checked={task.done} disabled={pending} onChange={toggle}
            aria-label={(task.body || "내용 없음") + (task.done ? " 완료 취소" : " 완료")}
            aria-describedby={error ? errorId : undefined}
            className="status-check" data-overdue={task.overdue && !task.done} />
        </label>
      }
      title={<span className={cn(task.done && "text-ink-3 line-through", !task.body && "italic text-ink-3")}>{task.body || "내용 없음"}</span>}
      sub={
        <>
          <Link href={"/s/" + task.spaceId + "/n/" + task.noteId}
            className="break-words hover:text-accent focus-visible:outline-2 focus-visible:outline-accent">
            {task.spaceName && task.spaceName + " · "}{task.noteTitle}
          </Link>
          {pending && <span role="status" className="block">반영 중…</span>}
          {error && <span id={errorId} role="alert" className="block text-accent">변경하지 못했습니다. 다시 체크해 주세요.</span>}
        </>
      }
      trailing={task.dueDate ? <DueBadge dueDate={task.dueDate} overdue={task.overdue} today={today} /> : undefined}
    />
  );
}
