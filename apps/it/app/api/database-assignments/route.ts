import { authApiUrl, COOKIE, requestOrigin } from "@factory_ai/auth";
import { NextRequest, NextResponse } from "next/server";

const headers = { "Cache-Control": "no-store" };

async function proxy(request: NextRequest) {
  const fail = (message: string, status: number) => NextResponse.json({ message }, { status, headers });
  const token = request.cookies.get(COOKIE)?.value;
  if (!token) return fail("Sign in again.", 401);

  const { method } = request;
  if (method !== "GET" && (request.headers.get("origin") !== requestOrigin(request) ||
      request.headers.get("x-jarvis-assignments") !== "1")) return fail("Use the IT Database Assignments page.", 403);

  const id = request.nextUrl.searchParams.get("id");
  if (method === "DELETE" && (!id || !/^[1-9]\d{0,9}$/.test(id))) return fail("Choose an assignment.", 400);

  try {
    const body = method === "POST" ? await request.text() : undefined;
    if (body && body.length > 4096) return fail("Assignment request is too large.", 413);
    const path = method === "DELETE" ? `/database-assignments/${id}` : "/database-assignments";
    const upstream = await fetch(authApiUrl(path), {
      method, body, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(25_000),
      headers: { Authorization: `Bearer ${token}`,
        ...(method !== "GET" && { "X-JARVIS-Assignments": "1" }),
        ...(body !== undefined && { "Content-Type": "application/json" }),
      },
    });
    return NextResponse.json(await upstream.json(), { status: upstream.status, headers });
  } catch {
    return fail("Database Assignments is unavailable.", 502);
  }
}

export const GET = proxy;
export const POST = proxy;
export const DELETE = proxy;
