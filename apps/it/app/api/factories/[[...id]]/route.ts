import { authApiUrl, COOKIE, requestOrigin } from "@factory_ai/auth";
import { NextRequest, NextResponse } from "next/server";

const headers = { "Cache-Control": "no-store" };

async function proxy(request: NextRequest, { params }: { params: { id?: string[] } }) {
  const token = request.cookies.get(COOKIE)?.value;
  if (!token) return NextResponse.json({ message: "Sign in again." }, { status: 401, headers });

  const { method } = request;
  const id = params.id ?? [];
  const editing = method === "PATCH";
  if (editing ? id.length !== 1 || !/^[1-9]\d{0,9}$/.test(id[0]) : id.length !== 0) {
    return NextResponse.json({ message: "Unknown factory action." }, { status: 404, headers });
  }
  if (method !== "GET" && (request.headers.get("origin") !== requestOrigin(request) ||
    request.headers.get("x-jarvis-factories") !== "1")) {
    return NextResponse.json({ message: "Use the IT Factories page." }, { status: 403, headers });
  }

  try {
    const body = method === "GET" ? undefined : await request.text();
    if (body !== undefined && body.length > 4096) {
      return NextResponse.json({ message: "Factory request is too large." }, { status: 400, headers });
    }
    const path = editing ? `/admin/data/factories/${id[0]}` : "/admin/data/factories";
    const url = new URL(authApiUrl(path));
    if (method === "GET") {
      url.searchParams.set("limit", "25");
      url.searchParams.set("offset", request.nextUrl.searchParams.get("offset") ?? "0");
    }
    const upstream = await fetch(url, {
      method,
      body,
      headers: { Authorization: `Bearer ${token}`, ...(body !== undefined && { "Content-Type": "application/json" }) },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(15_000),
    });
    return NextResponse.json(await upstream.json(), { status: upstream.status, headers });
  } catch {
    return NextResponse.json({ message: "Factory management is unavailable." }, { status: 502, headers });
  }
}

export const GET = proxy;
export const POST = proxy;
export const PATCH = proxy;
