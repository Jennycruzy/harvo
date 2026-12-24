import { describe, expect, it } from "vitest";
import { venueLine } from "../agent/venues.js";

const leg = (venues: string[]) => ({ in: "1", out: "1", venues });

describe("venueLine", () => {
  it("says so when both legs used the same venue, as in run 59", () => {
    expect(venueLine({ leg1: leg(["Raydium"]), leg2: leg(["Raydium"]), sameVenue: true })).toBe("Sold on Raydium, bought back on Raydium (same venue: no other route was as good).");
  });
  it("says so when the legs used different venues", () => {
    expect(venueLine({ leg1: leg(["Raydium"]), leg2: leg(["Orca", "Meteora"]), sameVenue: false })).toBe("Sold on Raydium, bought back on Orca + Meteora (different venue).");
  });
  it("handles a sale with no buy leg", () => {
    expect(venueLine({ leg1: leg(["Orca"]), leg2: undefined as never, sameVenue: false })).toBe("Sold on Orca.");
  });
});
