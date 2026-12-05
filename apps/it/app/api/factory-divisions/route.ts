import { authApiUrl, COOKIE, requestOrigin } from "@factory_ai/auth";
import { NextRequest, NextResponse } from "next/server";

const headers = { "Cache-Control": "no-store" };

async function proxy(request: NextRequest) {
  const fail = (message: string, status: number) => NextResponse.json({ message }, { status, headers });
  const token = request.cookies.get(COOKIE)?.value;
  if (!token) return fail("Sign in again.", 401);

  const { method } = request;
  if (method !== "GET" && (request.headers.get("origin") !== requestOrigin(request) ||
      request.headers.get("x-jarvis-factory-divisions") !== "1")) return fail("Use the IT Factory Divisions page.", 403);

  let path = "/admin/factory-divisions";
  if (method === "PATCH") {
    const factoryId = request.nextUrl.searchParams.get("factoryId") ?? "";
    const divisionId = request.nextUrl.searchParams.get("divisionId") ?? "";
    if (![factoryId, divisionId].every(id => /^[1-9]\d{0,9}$/.test(id))) return fail("Choose a factory division to edit.", 400);
    path += `/${factoryId}/${divisionId}`;
  }
  try {
    const body = method === "GET" ? undefined : await request.text();
    if (body && body.length > 4096) return fail("Request is too large.", 413);
    const upstream = await fetch(authApiUrl(path), {
      method, body, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(15_000),
      headers: { Authorization: `Bearer ${token}`, ...(body !== undefined && { "Content-Type": "application/json" }) },
    });
    return NextResponse.json(await upstream.json(), { status: upstream.status, headers });
  } catch {
    return fail("Factory Divisions is unavailable.", 502);
  }
}

export const GET = proxy;
export const POST = proxy;
export const PATCH = proxy;
