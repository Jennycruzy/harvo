import { expect, test } from "@playwright/test";
import { Connection, VersionedTransaction } from "@solana/web3.js";

const OWNER = "BUNwbMn4zG1eU6HHDxPmEPT2ue2EY5PazimFFqiRzeTK";
const WIF = "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm";

test("actions.json maps the blink paths", async ({ request }) => {
  const r = await request.get("/actions.json");
  expect(r.headers()["access-control-allow-origin"]).toBe("*");
  expect((await r.json()).rules.length).toBeGreaterThan(0);
});

test("grant action serves metadata with the action headers and answers preflight", async ({ request }) => {
  const r = await request.get(`/api/actions/grant?coins=${WIF}&multiple=1`);
  expect(r.status()).toBe(200);
  expect(r.headers()["x-action-version"]).toBeTruthy();
  expect(r.headers()["x-blockchain-ids"]).toContain("solana:");
  const j = await r.json();
  expect(j.type).toBe("action");
  expect(j.links.actions[0].type).toBe("transaction");
  expect(j.icon).toMatch(/^https?:\/\/.+\.svg$/);
  const pre = await request.fetch("/api/actions/grant", { method: "OPTIONS" });
  expect(pre.status()).toBe(204);
});

test("grant action builds a transaction that simulates cleanly and names the cap", async ({ request }) => {
  const r = await request.post(`/api/actions/grant?coins=${WIF}&multiple=1`, { data: { account: OWNER } });
  expect(r.status()).toBe(200);
  const j = await r.json();
  expect(j.message).toMatch(/up to [\d.]+ WIF/);
  expect(j.links.next.href).toContain("/api/actions/grant/confirm");
  const tx = VersionedTransaction.deserialize(Buffer.from(j.transaction, "base64"));
  const c = new Connection(process.env.SOLANA_RPC_URL ?? "https://api.mainnet-beta.solana.com", "confirmed");
  const sim = await c.simulateTransaction(tx, { sigVerify: false, replaceRecentBlockhash: true });
  expect(sim.value.err).toBeNull();
});

test("revoke action builds a transaction that simulates cleanly", async ({ request }) => {
  const r = await request.post(`/api/actions/revoke?coins=${WIF}`, { data: { account: OWNER } });
  expect(r.status()).toBe(200);
  const tx = VersionedTransaction.deserialize(Buffer.from((await r.json()).transaction, "base64"));
  const c = new Connection(process.env.SOLANA_RPC_URL ?? "https://api.mainnet-beta.solana.com", "confirmed");
  expect((await c.simulateTransaction(tx, { sigVerify: false, replaceRecentBlockhash: true })).value.err).toBeNull();
});

test("bad input gets a plain message, not a stack", async ({ request }) => {
  const r = await request.post(`/api/actions/grant?coins=nope`, { data: { account: OWNER } });
  expect(r.status()).toBeGreaterThanOrEqual(400);
  expect(JSON.stringify(await r.json())).not.toMatch(/node_modules|api-key|\.tsx?:\d+/);
});

test("top up action is available", async ({ request }) => {
  expect((await (await request.get(`/api/actions/topup?coins=${WIF}&multiple=2`)).json()).label).toBe("Top up");
});

test("dry run action is read only and says it is simulated", async ({ request }) => {
  const r = await request.get(`/api/actions/dry-run?wallet=EccxYg7rViwYfn9EMoNu7sUaV82QGyFt6ewiQaH1GYjv`, { timeout: 90_000 });
  const j = await r.json();
  expect(j.description).toContain("SIMULATED, NOTHING SENT");
  expect(JSON.stringify(j.links)).not.toContain('"transaction"');
});
