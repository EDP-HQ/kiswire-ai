import { authApiUrl, COOKIE, requestOrigin } from "@factory_ai/auth";
import { NextRequest, NextResponse } from "next/server";

const headers = { "Cache-Control": "no-store" };
const rowId = /^[1-9]\d{0,9}$/;

async function proxy(request: NextRequest, { params }: { params: { action?: string[] } }) {
  const token = request.cookies.get(COOKIE)?.value;
  if (!token) return NextResponse.json({ message: "Sign in again." }, { status: 401, headers });
  const { method } = request;
  const action = params.action ?? [];
  const [id, operation, grantId] = action;
  const known = (method === "GET" && (action.length === 0 || (action.length === 1 && id === "options"))) ||
    (method === "POST" && (action.length === 0 || (action.length === 2 && rowId.test(id) && operation === "roles"))) ||
    (method === "PUT" && action.length === 2 && rowId.test(id) && operation === "home") ||
    (method === "DELETE" && action.length === 3 && rowId.test(id) && operation === "roles" && rowId.test(grantId));
  if (!known) return NextResponse.json({ message: "Unknown user action." }, { status: 404, headers });
  if (method !== "GET" && (request.headers.get("origin") !== requestOrigin(request) ||
    request.headers.get("x-jarvis-users") !== "1")) {
    return NextResponse.json({ message: "Use the IT Users & Roles page." }, { status: 403, headers });
  }
  try {
    const body = method === "POST" || method === "PUT" ? await request.text() : undefined;
    if (body !== undefined && body.length > 2048) {
      return NextResponse.json({ message: "User request is too large." }, { status: 400, headers });
    }
    const path = "/admin/users" + (action.length ? "/" + action.join("/") : "");
    const response = await fetch(authApiUrl(path), {
      method, body,
      headers: { Authorization: `Bearer ${token}`, ...(body !== undefined && { "Content-Type": "application/json" }) },
      cache: "no-store", redirect: "error", signal: AbortSignal.timeout(15_000),
    });
    return NextResponse.json(await response.json(), { status: response.status, headers });
  } catch {
    return NextResponse.json({ message: "The Users & Roles service is unavailable." }, { status: 502, headers });
  }
}

export const GET = proxy;
export const POST = proxy;
export const PUT = proxy;
export const DELETE = proxy;
