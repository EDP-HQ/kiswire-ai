import { authApiUrl, COOKIE } from "@factory_ai/auth";
import { NextRequest, NextResponse } from "next/server";

export async function GET(request: NextRequest, { params }: { params: { message?: string[] } }) {
  const headers = { "Cache-Control": "no-store" };
  const token = request.cookies.get(COOKIE)?.value;
  if (!token) {
    return NextResponse.json({ message: "Sign in again to read your inbox." }, { status: 401, headers });
  }

  const parts = params.message ?? [];
  if (parts.length && (parts.length !== 2 || !parts.every((part) => /^[1-9]\d{0,9}$/.test(part)))) {
    return NextResponse.json({ message: "The message reference is invalid." }, { status: 400, headers });
  }
  const path = ["/mail/inbox", ...parts].join("/");
  try {
    const response = await fetch(authApiUrl(path), {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(18000),
    });
    return NextResponse.json(await response.json(), { status: response.status, headers });
  } catch {
    return NextResponse.json(
      { message: "Kiswire mail is temporarily unavailable. Try again shortly." },
      { status: 502, headers },
    );
  }
}
