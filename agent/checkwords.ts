import { dollarFigure, unitsShort } from "./units.js";
export interface PlainCheck {
  /** Short plain name of the check. */
  title: string;
  /** One sentence in everyday words, with the numbers. */
  sentence: string;
}

const trim = (n: number, dp: number): string => n.toLocaleString("en-US", { maximumFractionDigits: dp, minimumFractionDigits: 0 });
const coins = (raw: string, decimals: number | null): string => (decimals === null ? raw : unitsShort(Number(raw) / 10 ** decimals));
const sol = (lamports: string): string => `${trim(Number(lamports) / 1e9, 6)} SOL`;

const TITLES: Record<string, string> = {
  simulation: "The simulation ran",
  return: "Your value comes back",
  owner_sol: "Your SOL is untouched",
  agent_clean: "The agent keeps nothing",
  owner_outflow: "Only the allowed sale leaves your wallet",
  no_other_debit: "Nothing else is debited",
  agent_cost: "The agent's cost is within its limit",
};

/** Rewrites one stored check into plain words. Unknown checks keep their stored text. */
export function plainCheck(name: string, pass: boolean, detail: string, decimals: number | null, symbol: string): PlainCheck {
  const title = TITLES[name] ?? name.replaceAll("_", " ");
  let m: RegExpMatchArray | null;
  switch (name) {
    case "simulation":
      return { title, sentence: pass ? "The whole transaction ran on mainnet in simulation with no error." : `The transaction failed in simulation: ${detail}` };
    case "return":
      if ((m = detail.match(/^owner balance (\d+) -> (\d+), needs at least (\d+)(?: \(([\d.]+)%\))?$/))) {
        const [a, b, c] = [m[1]!, m[2]!, m[3]!].map((x) => coins(x, decimals));
        return { title, sentence: `You hold ${a} ${symbol} before and ${b} after. At least ${c} had to come back, which is ${m[4] ?? 99}% of what was sold.${pass ? "" : " Less than that came back, so nothing is sent."}` };
      }
      if ((m = detail.match(/^received \$([\d.]+), needs at least \$([\d.]+)(?: \(([\d.]+)%\))?$/))) return { title, sentence: `The coin you end up with is worth $${dollarFigure(Number(m[1]))} and at least $${dollarFigure(Number(m[2]))} had to come back (${m[3] ?? 99}% of what was sold).${pass ? "" : " Less than that came back, so nothing is sent."}` };
      return { title, sentence: pass ? "At least 99% of the value came back." : `Less than 99% of the value came back, so nothing is sent. ${detail}` };
    case "owner_sol":
      if ((m = detail.match(/^owner SOL (\d+) -> (\d+) lamports$/))) {
        return { title, sentence: pass ? `Your SOL stayed at ${sol(m[1]!)}. You pay no fees.` : `Your SOL changed from ${sol(m[1]!)} to ${sol(m[2]!)}, so nothing is sent.` };
      }
      return { title, sentence: pass ? "Your SOL did not change." : `Your SOL changed. ${detail}` };
    case "agent_clean":
      if ((m = detail.match(/^agent wSOL (\d+), agent coin account (closed|still open)$/))) {
        return { title, sentence: pass ? "The agent kept nothing: no SOL or coins left in its accounts." : `The agent would keep something behind (${m[1] !== "0" ? "wrapped SOL left over" : "its coin account stays open"}), so nothing is sent.` };
      }
      return { title, sentence: pass ? "The agent kept nothing: no SOL or coins left in its accounts." : `The agent would keep something behind. ${detail}` };
    case "owner_outflow":
      if ((m = detail.match(/^transfers from owner accounts: (\d+), approves: (\d+), owner signs: (true|false), other token instructions: (\d+)$/))) {
        const [moves, approves, signs, other] = [Number(m[1]), Number(m[2]), m[3] === "true", Number(m[4])];
        if (!pass) return { title, sentence: `Something besides the one allowed sale touched your accounts (${moves} moves out, ${other} other token actions), so nothing is sent.` };
        const permission = approves > 0 ? "The permission is signed inside this simulation." : signs ? "You signed it." : "The agent used the permission you already gave, so you sign nothing now.";
        return { title, sentence: `Exactly one coin move leaves your accounts, and it is the sale you allowed, for no more than the amount you allowed. ${permission}` };
      }
      return { title, sentence: pass ? "Only the allowed sale leaves your accounts." : `More than the allowed sale touched your accounts. ${detail}` };
    case "no_other_debit":
      return { title, sentence: pass ? "No other account of yours lost anything, and only known programs were used." : `Something else would lose value or an unknown program was used, so nothing is sent. ${detail}` };
    case "agent_cost":
      if ((m = detail.match(/^agent paid (-?\d+) lamports, limit (\d+)$/))) return { title, sentence: `The agent pays ${sol(m[1]!)} in fees, and its limit is ${sol(m[2]!)}.${pass ? "" : " That is over the limit, so nothing is sent."}` };
      return { title, sentence: detail };
    default:
      return { title, sentence: detail };
  }
}
