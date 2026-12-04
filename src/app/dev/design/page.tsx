import { notFound } from "next/navigation";
import { HomeHero } from "@/components/screens/HomeHero";
import { HomeFocus } from "@/components/screens/HomeFocus";
import { HomeProjects } from "@/components/screens/HomeProjects";
import { ProfileForm } from "@/components/screens/ProfileForm";
import { Timetable } from "@/components/screens/Timetable";
import { Logo } from "@/components/ui/Logo";
import { ThemePreference } from "@/components/screens/AccountControls";
import { CalendarDays, Settings, Home, CheckSquare } from "lucide-react";
import Link from "next/link";
import styles from "@/components/screens/Dashboard.module.css";

// 예시 데이터는 개발 경로에만 둔다. 운영에서는 인증과 관계없이 404로 처리한다.
export default async function DesignPreview({ searchParams }: { searchParams: Promise<{ screen?: string }> }) {
  if (process.env.NODE_ENV === "production") notFound();
  const { screen } = await searchParams;
  const today="2026-12-04";
  return <div className="app-shell"><header className="app-topbar"><Logo /><span className="ml-auto text-xs text-ink-2">개발용 미리보기</span></header><div className="app-body"><nav className="app-sidebar" aria-label="개발 미리보기"><div className="sidebar-brand"><Logo /></div>{[["home","홈"],["profile","프로필"],["timetable","시간표"]].map(([key,label])=><Link key={key} href={`?screen=${key}`} className="sidebar-link">{label}</Link>)}<ThemePreference /></nav><main className="app-main">
  {screen === "profile" ? <div className="workspace-page"><h1 className="page-title">프로필 수정</h1><div style={{maxWidth:680}}><ProfileForm profile={{name:"모아",email:"preview@example.invalid",bio:"함께 기록하는 사람",tone:"lavender",image:null,version:1}} /></div></div> : screen === "timetable" ? <div className="workspace-page"><Timetable slots={[{id:"11111111-1111-4111-8111-111111111111",version:1,title:"프론트엔드 스터디와 다음 주 발표 자료 준비",weekday:1,from:"19:00",to:"20:30",startDate:today,endDate:"2027-03-01",memo:"온라인 모임"}]} today={today} /></div> : <div className={styles.home}><header className={styles.greeting}><div><span className={styles.date}>12월 4일 금요일 · 개발용 예시</span><h1>반가워요, 모아님</h1></div><Link className={styles.settings} href="?screen=profile" aria-label="설정"><Settings size={21}/></Link></header><HomeHero href="/dev/design" /><section className={styles.agenda}><div className={styles.sectionHeading}><h2>오늘의 일정</h2></div><div className={styles.agendaItem}><small>19:00 – 20:30 · 온라인</small><strong>프론트엔드 스터디</strong></div></section><div className={styles.overview}><HomeFocus today={today} items={[{id:"preview",title:"React 4장 읽고 다음 주 스터디에서 함께 이야기할 질문 남기기",context:"프론트엔드 스터디",due:today,href:"/dev/design"},{id:"preview2",title:"홈 화면 시안 정리",context:"서비스 리뉴얼",due:"2026-12-07",href:"/dev/design"}]} /><section className={styles.welcome}><h2>이어서 쓰는 노트</h2><p>이번 주 스터디 기록</p><p>프론트엔드 스터디 · 10분 전</p></section></div><section className={styles.section}><h2 className="mb-3 font-semibold">함께하는 프로젝트</h2><HomeProjects userId="design-preview" initial={{folders:[],assignments:{}}} projects={["프론트엔드 스터디","서비스 리뉴얼"].map((name,index)=>({id:`preview-${index}`,name,kindLabel:index ? "일반":"스터디",noteCount:8,activityLabel:"오늘",people:[]}))} /></section></div>}
  </main></div><nav className="app-bottomnav" aria-label="미리보기 메뉴">{[[Home,"홈","home"],[CheckSquare,"프로필","profile"],[CalendarDays,"시간표","timetable"]].map(([Icon,label,key])=>{ const Mark=Icon as typeof Home; return <Link key={String(key)} className="bottom-tab" href={`?screen=${key}`}><Mark size={20}/>{String(label)}</Link>; })}</nav></div>;
}
