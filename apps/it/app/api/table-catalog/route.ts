import { authApiUrl, COOKIE, requestOrigin } from "@factory_ai/auth";
import { NextRequest, NextResponse } from "next/server";

const headers = { "Cache-Control": "no-store" };

async function proxy(request: NextRequest) {
  const fail = (message: string, status: number) => NextResponse.json({ message }, { status, headers });
  const token = request.cookies.get(COOKIE)?.value;
  if (!token) return fail("Sign in again.", 401);
  const write = request.method === "POST";
  const action = request.nextUrl.searchParams.get("action");
  if (write && (request.headers.get("origin") !== requestOrigin(request) ||
      request.headers.get("x-jarvis-collection") !== "1")) return fail("Use the IT portal.", 403);
  const allowed = write ? ["classify", "review", "classify-all", "stop-all"] : [null, "progress"];
  if (!allowed.includes(action)) return fail("Invalid catalog action.", 400);
  try {
    const body = write ? await request.text() : undefined;
    if (body && body.length > 16_000) return fail("Catalog request is too large.", 413);
    const upstream = await fetch(authApiUrl(action ? "/table-catalog/" + action : "/table-catalog"), {
      method: request.method, cache: "no-store", redirect: "error", body,
      headers: { Authorization: "Bearer " + token, ...(write && {
        "X-JARVIS-Collection": "1", "Content-Type": "application/json",
      }) },
      signal: AbortSignal.timeout(write ? 112_000 : 20_000),
    });
    return NextResponse.json(await upstream.json(), { status: upstream.status, headers });
  } catch {
    return fail("Table Catalog unavailable. Reload to see which drafts were saved.", 502);
  }
}

export const GET = proxy;
export const POST = proxy;

