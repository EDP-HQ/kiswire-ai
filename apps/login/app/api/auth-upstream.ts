import { authApiUrl, requestOrigin } from "@factory_ai/auth";
import { NextResponse } from "next/server";

export function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  return origin === null || origin === requestOrigin(request);
}

export function authJson(data: unknown, status = 200): NextResponse {
  return NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

export function postAuth(path: "/auth/login" | "/auth/logout", body: unknown) {
  return fetch(authApiUrl(path), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(10000),
  });
}

export function forwardSessionCookie(upstream: Response, response: NextResponse): NextResponse {
  const cookie = upstream.headers.get("set-cookie");
  if (!cookie) return authJson({ error: "unavailable" }, 503);
  response.headers.set("Set-Cookie", cookie);
  return response;
}
