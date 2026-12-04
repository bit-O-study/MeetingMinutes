import { Timetable } from "@/components/screens/Timetable";
import { myTimetable } from "@/lib/timetable-data";
import { todayInSeoul } from "@/lib/utils";
export default async function TimetablePage({ searchParams }: { searchParams: Promise<{ edit?: string }> }) {
  const [slots, query] = await Promise.all([myTimetable(), searchParams]);
  return <div className="workspace-page"><Timetable key={query.edit} slots={slots} today={todayInSeoul()} editId={query.edit} /></div>;
}
