"use client";

import { useState } from "react";
import { CalendarPlus } from "lucide-react";
import { useRouter } from "next/navigation";

import { buttonClass } from "@/components/ui/Button";

/**
 * 확정한 투표 날짜를 프로젝트 약속으로 잇는다. 투표는 개인 소유라 어느 프로젝트인지는 여기서 고른다.
 * 바로 만들지 않고 약속 창을 채워 열기만 한다 — 시각과 회의록 여부는 사람이 정한다.
 */
export function PollToAppointment({ day, title, location, projects }: {
  day: string;
  title: string;
  location: string;
  projects: { id: string; name: string }[];
}) {
  const router = useRouter();
  const [spaceId, setSpaceId] = useState(projects[0]?.id ?? "");
  if (projects.length === 0) return null;

  function open() {
    const query = new URLSearchParams({ tab: "meetings", new: "1", start: day, title: title.slice(0, 120) });
    if (location) query.set("location", location.slice(0, 200));
    router.push(`/s/${spaceId}?${query}`);
  }

  return (
    <div className="flex w-full flex-wrap items-center gap-2">
      <select aria-label="약속을 만들 프로젝트" value={spaceId} onChange={(event) => setSpaceId(event.target.value)}
        className="h-11 min-w-0 flex-1 rounded-lg border border-line-2 bg-surface px-3 text-sm text-ink md:h-9 md:max-w-60 md:flex-none">
        {projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}
      </select>
      <button type="button" onClick={open} className={buttonClass("primary", "sm", "pointer-coarse:h-11")}>
        <CalendarPlus className="size-4" />프로젝트 약속 만들기
      </button>
    </div>
  );
}
