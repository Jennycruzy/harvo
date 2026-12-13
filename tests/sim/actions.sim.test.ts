import { Connection, VersionedTransaction } from "@solana/web3.js";
import { describe, expect, it } from "vitest";
import * as grant from "../../web/app/api/actions/grant/route";
import * as revoke from "../../web/app/api/actions/revoke/route";
import * as dry from "../../web/app/api/actions/dry-run/route";

const enabled = Boolean(process.env.CG_API_KEY && (process.env.SOLANA_RPC_URL || process.env.HELIUS_API_KEY));
const OWNER = "BUNwbMn4zG1eU6HHDxPmEPT2ue2EY5PazimFFqiRzeTK";
const WIF = "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm";
const url = process.env.SOLANA_RPC_URL || `https://mainnet.helius-rpc.com/?api-key=${process.env.HELIUS_API_KEY}`;

const post = (path: string, account: string) =>
  new Request(`http://localhost${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ account }) });

async function simulate(txB64: string) {
  const tx = VersionedTransaction.deserialize(Buffer.from(txB64, "base64"));
  return new Connection(url, "confirmed").simulateTransaction(tx, { sigVerify: false, replaceRecentBlockhash: true, commitment: "confirmed" });
}

describe.skipIf(!enabled)("Blink routes on mainnet, simulation only", () => {
  it("grant with coins named: the unsigned transaction simulates with no error", async () => {
    const r = await grant.POST(post(`/api/actions/grant?coins=${WIF}&multiple=1`, OWNER));
    expect(r.status).toBe(200);
    expect((await simulate((await r.json()).transaction)).value.err).toBeNull();
  });

  it("grant with no coins named: picks the account's own coins below cost, or says plainly that there are none", async () => {
    const r = await grant.POST(post("/api/actions/grant?multiple=1", OWNER));
    const j = await r.json();
    if (r.status === 200) expect((await simulate(j.transaction)).value.err).toBeNull();
    else expect(j.message).toBe("None of your coins are below your average cost right now. Try the dry run.");
  });

  it("revoke with no coins named: removes every permission the agent holds, and the transaction simulates", async () => {
    const r = await revoke.POST(post("/api/actions/revoke", OWNER));
    expect(r.status).toBe(200);
    expect((await simulate((await r.json()).transaction)).value.err).toBeNull();
  });

  it("revoke on an account where the agent holds nothing says so in plain words", async () => {
    const r = await revoke.POST(post("/api/actions/revoke", "EccxYg7rViwYfn9EMoNu7sUaV82QGyFt6ewiQaH1GYjv"));
    expect(r.status).toBe(400);
    expect((await r.json()).message).toMatch(/nothing to revoke/);
  });

  it("a bare grant link offers a budget choice instead of a dead link", async () => {
    const j = await (await grant.GET(new Request("http://localhost/api/actions/grant"))).json();
    expect(j.links.actions[0].href).toContain("multiple={multiple}");
    expect(j.links.actions[0].parameters[0].name).toBe("multiple");
  });

  it("a bare dry run link asks for a wallet, and posting one returns a plain result with no transaction", async () => {
    const ask = await (await dry.GET(new Request("http://localhost/api/actions/dry-run"))).json();
    expect(ask.links.actions[0]).toMatchObject({ type: "post", parameters: [{ type: "text", name: "wallet" }] });
    const r = await dry.POST(new Request("http://localhost/api/actions/dry-run?wallet=EccxYg7rViwYfn9EMoNu7sUaV82QGyFt6ewiQaH1GYjv", { method: "POST", body: "{}" }));
    const j = await r.json();
    expect(r.status).toBe(200);
    expect(j.links.next.type).toBe("inline");
    expect(j.links.next.action.description).toContain("SIMULATED, NOTHING SENT");
    expect(JSON.stringify(j)).not.toContain('"transaction"');
    const bad = await dry.POST(new Request("http://localhost/api/actions/dry-run?wallet=nope", { method: "POST", body: "{}" }));
    expect(bad.status).toBe(400);
  });
});
