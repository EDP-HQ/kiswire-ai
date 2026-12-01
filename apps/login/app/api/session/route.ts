import { cookies } from "next/headers";
import { COOKIE, verifyToken } from "@factory_ai/auth";
import { authJson } from "../auth-upstream";

export async function GET() {
  try {
    const session = await verifyToken(cookies().get(COOKIE)?.value);
    if (!session) return authJson({ error: "unauthenticated" }, 401);
    const { displayName, groupId, userId, divisionCode, roles } = session;
    return authJson({ displayName, groupId, userId, divisionCode, roles });
  } catch {
    return authJson({ error: "unavailable" }, 503);
  }
}
