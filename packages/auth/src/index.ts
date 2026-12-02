import { NextRequest, NextResponse } from "next/server";
import type { Session } from "@factory_ai/types";

export const COOKIE = "jarvis_token";

export function requestOrigin(request: Request): string {
  const url = new URL(request.url);
  const host = request.headers.get("host");
  return host ? new URL(url.protocol + "//" + host).origin : url.origin;
}

export function authApiUrl(path: string): URL {
  const base = process.env.API_INTERNAL_URL ?? process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:9000";
  return new URL(path, base);
}

export async function verifyToken(token?: string): Promise<Session | null> {
  if (!token) return null;
  const response = await fetch(authApiUrl("/auth/me"), {
    headers: { Authorization: "Bearer " + token },
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(5000),
  });
  if (response.status === 401) return null;
  if (!response.ok) throw new Error("Session service is unavailable");
  return response.json() as Promise<Session>;
}

/** Use in each app's middleware.ts. Every UI port requires login. */
export function requireLogin(opts: { allowedDivision?: string } = {}) {
  return async function middleware(req: NextRequest) {
    if (req.method === "GET" && ["/api/hub-status", "/api/hub-status/events"].includes(req.nextUrl.pathname)) {
      return NextResponse.next();
    }

    let session: Session | null;
    try {
      session = await verifyToken(req.cookies.get(COOKIE)?.value);
    } catch {
      return new NextResponse("Session service is unavailable. Please try again shortly.", {
        status: 503,
        headers: { "Cache-Control": "no-store" },
      });
    }
    if (!session) {
      const origin = new URL(requestOrigin(req));
      const returnTo = new URL(req.url);
      returnTo.hostname = origin.hostname;
      returnTo.port = origin.port;

      const loginUrl = process.env.NEXT_PUBLIC_LOGIN_URL;
      const url = loginUrl ? new URL(loginUrl) : new URL("/login", origin);
      if (!loginUrl) url.port = "4000";
      url.searchParams.set("next", returnTo.href);
      return NextResponse.redirect(url);
    }
    return NextResponse.next();
  };
}

export const can = {
  isIT: (s: Session) => s.roles.includes("it_admin"),
  viewDivision: (s: Session, divisionId: number) =>
    s.roles.includes("it_admin") || s.divisionId === divisionId,
  editWorkflow: (s: Session, divisionId: number) =>
    s.roles.includes("cross_division_editor") ||
    (s.roles.includes("division_editor") && s.divisionId === divisionId),
  publishWorkflow: (s: Session, divisionId: number) =>
    s.roles.includes("it_admin") ||
    (s.roles.includes("division_approver") && s.divisionId === divisionId),
};
