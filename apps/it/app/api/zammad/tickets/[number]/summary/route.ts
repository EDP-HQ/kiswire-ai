import { authApiUrl, COOKIE } from "@factory_ai/auth";
import { NextRequest, NextResponse } from "next/server";

export async function GET(request: NextRequest, { params }: { params: { number: string } }) {
  const headers = { "Cache-Control": "no-store" };
  const token = request.cookies.get(COOKIE)?.value;
  if (!token) {
    return NextResponse.json({ message: "Sign in again to look up a ticket." }, { status: 401, headers });
  }

  try {
    const path = `/zammad/tickets/${encodeURIComponent(params.number)}/summary`;
    const response = await fetch(authApiUrl(path), {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(18000),
    });
    const data: unknown = await response.json();
    return NextResponse.json(data, { status: response.status, headers });
  } catch {
    return NextResponse.json(
      { message: "Ticket lookup is temporarily unavailable. Try again shortly." },
      { status: 502, headers },
    );
  }
}
