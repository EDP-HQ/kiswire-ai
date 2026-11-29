import { jwtVerify } from "jose";
import { NextRequest, NextResponse } from "next/server";
import type { Session } from "@kiswire/types";

export const COOKIE = "jarvis_token";
const secret = () => new TextEncoder().encode(process.env.JWT_SECRET!);

export async function verifyToken(token?: string): Promise<Session | null> {
  if (!token) return null;
  try { return (await jwtVerify(token, secret())).payload as unknown as Session; }
  catch { return null; }
}

/** Use in each app's middleware.ts. Every UI port requires login. */
export function requireLogin(opts: { allowedDivision?: string } = {}) {
  return async function middleware(req: NextRequest) {
    const session = await verifyToken(req.cookies.get(COOKIE)?.value);
    if (!session) {
      const url = new URL(process.env.NEXT_PUBLIC_LOGIN_URL ?? "http://localhost:4000/login");
      url.searchParams.set("next", req.url);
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
