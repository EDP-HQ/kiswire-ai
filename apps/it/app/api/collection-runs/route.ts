import { authApiUrl, COOKIE, requestOrigin } from "@factory_ai/auth";
import { NextRequest, NextResponse } from "next/server";

const headers = { "Cache-Control": "no-store" };

async function proxy(request: NextRequest) {
  const token = request.cookies.get(COOKIE)?.value;
  if (!token) return NextResponse.json({ message: "Sign in again." }, { status: 401, headers });
  const write = request.method === "POST";
  if (write && (request.headers.get("origin") !== requestOrigin(request) ||
      request.headers.get("x-jarvis-collection") !== "1")) {
    return NextResponse.json({ message: "Collection must start from this portal." }, { status: 403, headers });
  }
  try {
    const result = await fetch(authApiUrl("/collection-runs"), {
      method: request.method,
      headers: { Authorization: `Bearer ${token}`, ...(write && { "X-JARVIS-Collection": "1" }) },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(write ? 115_000 : 10_000),
    });
    return NextResponse.json(await result.json(), { status: result.status, headers });
  } catch {
    return NextResponse.json({ message: "Collection service unavailable. Check run history before retrying." },
      { status: 502, headers });
  }
}

export const GET = proxy;
export const POST = proxy;
