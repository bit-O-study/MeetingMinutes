import { NextResponse, type NextRequest } from "next/server";

import { PATH_HEADER } from "@/lib/login-input";

/**
 * 지금 연 주소를 레이아웃에 알려 준다. 레이아웃은 자기 주소를 알 방법이 없어,
 * 로그인이 풀린 채 노트 링크를 열면 로그인 뒤 홈으로 갔다.
 * 권한은 여기서 보지 않는다. 화면과 서버 액션이 각자 확인한다.
 */
export function proxy(request: NextRequest) {
  const headers = new Headers(request.headers);
  const { pathname, searchParams } = request.nextUrl;
  const query = new URLSearchParams(searchParams);
  query.delete("_rsc");
  headers.set(PATH_HEADER, query.size ? `${pathname}?${query}` : pathname);
  return NextResponse.next({ request: { headers } });
}

export const config = {
  matcher: ["/s/:path*", "/projects", "/tasks", "/calendar/:path*", "/polls/:path*", "/inbox", "/search", "/settings/:path*", "/spaces/new"],
};
