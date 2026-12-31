import { isIP } from "node:net";

/**
 * 시도 횟수를 셀 때 쓰는 접속 주소. 누구나 적을 수 있는 헤더는 믿지 않는다.
 *
 * - Vercel: 플랫폼이 덮어쓰는 값
 * - 자체 서버: 바깥에서는 Cloudflare로만 들어온다(앱은 127.0.0.1에서만 듣는다).
 *   Cloudflare는 CF-Connecting-IP를 늘 실제 주소로 덮어쓴다.
 * - 그 밖: 구분할 수 없으므로 모두 "local" 하나로 센다.
 */
export function addressFrom(headers: Pick<Headers, "get">, onVercel = Boolean(process.env.VERCEL)): string {
  if (onVercel) return headers.get("x-vercel-forwarded-for") ?? "unknown";
  const address = headers.get("cf-connecting-ip")?.trim() ?? "";
  if (!headers.get("cf-ray") || !isIP(address)) return "local";
  // IPv6는 한 집이 /64를 통째로 받는다. 주소를 바꿔 가며 제한을 피하지 못하게 앞 네 칸만 쓴다.
  return isIP(address) === 6 ? `${expandIpv6(address).slice(0, 4).join(":")}::/64` : address;
}

function expandIpv6(address: string): string[] {
  const [head, tail] = address.toLowerCase().split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const gap = address.includes("::") ? Array<string>(Math.max(0, 8 - left.length - right.length)).fill("0") : [];
  return [...left, ...gap, ...right].map((part) => part.replace(/^0+(?=.)/, ""));
}
