import "server-only";
import { NextResponse } from "next/server";
import { allow, clientIp } from "./ratelimit";
import { BadAddress } from "./portfolio";

export const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "cache-control": "no-store" } });

/** Plain-words error response. Details stay in the server log, never the key or a stack. */
export function fail(e: unknown) {
  if (e instanceof BadAddress) return json({ error: e.message }, 400);
  const msg = (e as Error).message ?? "unknown";
  console.error("api error:", msg.replace(/api-key=[^&\s]+/g, "api-key=…"));
  if (/not set on the server/.test(msg)) return json({ error: "The service is not configured yet." }, 503);
  return json({ error: "Something went wrong reading the network. Try again in a moment." }, 502);
}

export const limited = (req: Request, bucket: string, limit = 10) =>
  allow(`${bucket}:${clientIp(req)}`, limit) ? null : json({ error: "Too many requests. Wait a minute and try again." }, 429);
