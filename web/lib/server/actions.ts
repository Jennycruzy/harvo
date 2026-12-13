import "server-only";
import { NextResponse } from "next/server";

/** Headers the Solana Actions standard asks for, so wallets and dial.to can read these endpoints. */
export const ACTION_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,POST,PUT,OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, Content-Encoding, Accept-Encoding, X-Action-Version, X-Blockchain-Ids",
  "Access-Control-Expose-Headers": "X-Action-Version, X-Blockchain-Ids",
  "X-Action-Version": "2.1.3",
  "X-Blockchain-Ids": "solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp",
  "Content-Type": "application/json",
  "Cache-Control": "no-store",
};

export const actionJson = (body: unknown, status = 200) => new NextResponse(JSON.stringify(body), { status, headers: ACTION_HEADERS });
export const actionError = (message: string, status = 400) => actionJson({ message }, status);
export const actionOptions = () => new NextResponse(null, { status: 204, headers: ACTION_HEADERS });

export const origin = (req: Request): string => {
  const u = new URL(req.url);
  const proto = req.headers.get("x-forwarded-proto") ?? u.protocol.replace(":", "");
  return `${proto}://${req.headers.get("x-forwarded-host") ?? u.host}`;
};

export const icon = (req: Request): string => `${origin(req)}/blink.svg`;
