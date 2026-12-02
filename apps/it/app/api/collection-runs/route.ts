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
    const selection = !write && request.nextUrl.searchParams.get("objectId");
    const access = write && request.nextUrl.searchParams.get("access");
    let path = "/collection-runs";
    if (access === "request") {
      path += "/access-requests";
    } else if (access) {
      if (!/^[0-9a-f-]{36}$/i.test(access)) {
        return NextResponse.json({ message: "Invalid access request." }, { status: 400, headers });
      }
      path += `/access-requests/${access}/review`;
    } else if (selection) {
      if (!/^\d{1,10}$/.test(selection)) {
        return NextResponse.json({ message: "Invalid DB1 selection." }, { status: 400, headers });
      }
      path += `/objects/${selection}`;
    } else if (!write && request.nextUrl.searchParams.get("catalog") === "1") {
      path += "/objects";
    }
    const body = write ? await request.text() : undefined;
    if (body && body.length > (access ? 12_000 : 256)) {
      return NextResponse.json({ message: "Invalid DB1 selection." }, { status: 400, headers });
    }
    const result = await fetch(authApiUrl(path), {
      method: request.method,
      headers: { Authorization: `Bearer ${token}`, ...(write && {
        "X-JARVIS-Collection": "1", "Content-Type": "application/json",
      }) },
      body: write ? body || "{}" : undefined,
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
