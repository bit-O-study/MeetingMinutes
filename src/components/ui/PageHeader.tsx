/** 화면 공통 상단 줄: 제목 · 보조 전환 · 주 동작. 화면마다 제목 영역 모양이 달라지지 않게 한다. */
export function PageHeader({
  title,
  children,
  actions,
}: {
  title: string;
  children?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <header className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
      <h1 className="page-title">{title}</h1>
      {children}
      {actions && <div className="ml-auto flex items-center gap-2">{actions}</div>}
    </header>
  );
}
