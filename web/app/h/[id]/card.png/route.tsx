import { ImageResponse } from "next/og";
import { HarvestTicket } from "@/components/HarvestTicket";
import { loadCard } from "@/lib/server/card";
import { BLACK, BOLD } from "@/lib/server/cardfonts";

/** The card as an image, for posts and link previews. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const card = await loadCard((await params).id).catch(() => null);
  if (!card) return new Response("No such harvest.", { status: 404 });
  return new ImageResponse(<HarvestTicket card={card} u={(n) => `${n}px`} />, {
    width: 1200,
    height: 630,
    fonts: [{ name: "Schibsted", data: BOLD, weight: 700 }, { name: "Schibsted", data: BLACK, weight: 900 }],
    headers: { "cache-control": "public, max-age=3600, s-maxage=86400" },
  });
}
