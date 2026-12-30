/**
 * 브라우저가 보낸 Origin이 이 서비스의 주소인지 확인한다.
 *
 * 자체 서버에서는 Next가 127.0.0.1에서 돌아 request.url이 공개 주소와 다르다.
 * request.url만 비교하면 정상 요청까지 막히므로 Host와 공개 주소도 함께 본다.
 */
export function isOwnOrigin(request: Request, publicUrl = process.env.NEXT_PUBLIC_APP_URL): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  const url = new URL(request.url);
  const allowed = [url.origin];
  const host = request.headers.get("host");
  if (host) allowed.push(`${url.protocol}//${host}`);
  if (publicUrl) {
    try { allowed.push(new URL(publicUrl).origin); } catch { /* 잘못 적힌 설정은 허용 목록에 넣지 않는다. */ }
  }
  return allowed.includes(origin);
}
