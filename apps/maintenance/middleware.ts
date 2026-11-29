import { requireLogin } from "@kiswire/auth";
export const middleware = requireLogin();
export const config = { matcher: ["/((?!_next|favicon.ico).*)"] };
