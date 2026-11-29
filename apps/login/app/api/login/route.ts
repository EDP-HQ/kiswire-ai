import { NextResponse } from "next/server";
import { COOKIE } from "@kiswire/auth";

// division -> app port (for redirect after login)
const HOME: Record<string, string> = { MAINTENANCE: "http://localhost:4001", FINANCE: "http://localhost:4002", IT: "http://localhost:4020" };

export async function POST(req: Request) {
  const body = await req.json();
  const r = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/auth/login`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  if (!r.ok) return NextResponse.json({ error: "invalid" }, { status: 401 });
  const { accessToken, user } = await r.json();
  const res = NextResponse.json({ ok: true, divisionHome: HOME[user.divisionCode ?? ""] });
  // NOTE: cookies are per-host (not per-port), so localhost:4000-4020 share this cookie.
  res.cookies.set(COOKIE, accessToken, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 8 * 3600 });
  return res;
}
