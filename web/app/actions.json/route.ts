import { ACTION_HEADERS } from "@/lib/server/actions";

export const GET = () =>
  new Response(JSON.stringify({ rules: [{ pathPattern: "/blink/**", apiPath: "/api/actions/**" }, { pathPattern: "/api/actions/**", apiPath: "/api/actions/**" }] }), { headers: ACTION_HEADERS });
export const OPTIONS = () => new Response(null, { status: 204, headers: ACTION_HEADERS });
