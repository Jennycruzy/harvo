import { PublicKey, type Connection } from "@solana/web3.js";

const PAGE = 1000;
const MOST_PAGES = 20;

/**
 * The memos of every transaction that landed for one address, from the list Solana gives a thousand at a time, so a
 * whole record can be checked without asking for each transaction. Only what is new is read again.
 */
export class MemoList {
  private memos = new Map<string, string>();
  private newest: string | undefined;
  private readAt = 0;
  private reading: Promise<void> | null = null;
  constructor(private readonly address: string, private readonly freshForMs = 20_000) {}

  /** The memo of a transaction, or undefined when the list does not hold it. */
  async memoOf(c: Connection, signature: string, now = Date.now()): Promise<string | undefined> {
    if (!this.memos.has(signature) && now - this.readAt > this.freshForMs) {
      this.reading ??= this.read(c, now).finally(() => { this.reading = null; });
      await this.reading;
    }
    return this.memos.get(signature);
  }

  private async read(c: Connection, now: number): Promise<void> {
    const found: Array<[string, string]> = [];
    let first: string | undefined;
    let before: string | undefined;
    for (let k = 0; k < MOST_PAGES; k++) {
      const page = await c.getSignaturesForAddress(new PublicKey(this.address), { until: this.newest, before, limit: PAGE }, "confirmed");
      first ??= page[0]?.signature;
      for (const s of page) if (!s.err && s.memo) found.push([s.signature, s.memo]);
      if (page.length < PAGE) break;
      before = page.at(-1)!.signature;
    }
    // Kept only once every page was read, so a failure half way leaves no gap behind the newest one.
    for (const [sig, memo] of found) this.memos.set(sig, memo);
    this.newest = first ?? this.newest;
    this.readAt = now;
  }
}
