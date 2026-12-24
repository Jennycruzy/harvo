import { getAssociatedTokenAddressSync, NATIVE_MINT, TOKEN_PROGRAM_ID, ASSOCIATED_TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { ComputeBudgetProgram, Connection, PublicKey, SystemProgram, TransactionInstruction } from "@solana/web3.js";

/** pump.fun's programs, as far as the buyback needs them: the creator fees for a coin whose fees are split between wallets. Paying them out is open to anyone; the split itself is fixed on chain. */
const PUMP = new PublicKey("6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P");
const AMM = new PublicKey("pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA");
const FEES = new PublicKey("pfeeUxB6jkeY1Hxd7CsFCAjcbHA9rWtchMGdZ6VojVZ");
const pda = (seeds: Array<string | PublicKey>, program: PublicKey) => PublicKey.findProgramAddressSync(seeds.map((s) => (typeof s === "string" ? Buffer.from(s) : s.toBuffer())), program)[0];
const ataOf = (owner: PublicKey) => getAssociatedTokenAddressSync(NATIVE_MINT, owner, true, TOKEN_PROGRAM_ID);
const SHARING_CONFIG = Buffer.from([216, 74, 9, 0, 56, 140, 93, 75]);

/** A number inside an account, or 0 when the account is missing or of an older, shorter layout. */
const u64 = (d: Buffer | undefined, at: number): bigint => (d && d.length >= at + 8 ? d.readBigUInt64LE(at) : 0n);

export interface FeeSplit {
  config: PublicKey;
  shares: Array<{ address: PublicKey; bps: number }>;
  /** Lamports waiting to be paid out, wherever pump.fun keeps them. */
  waiting: bigint;
  pool: PublicKey;
}

/** The split written in a sharing config account, or null when it is not one, is for another coin, or is paused. */
export function decodeSplit(data: Buffer, mint: PublicKey): FeeSplit["shares"] | null {
  if (data.length < 80 || !data.subarray(0, 8).equals(SHARING_CONFIG)) return null;
  // discriminator 8, bump 1, version 1, status 1, mint 32, admin 32, admin_revoked 1, then the list
  if (data[10] !== 1 || !new PublicKey(data.subarray(11, 43)).equals(mint)) return null;
  const n = data.readUInt32LE(76);
  if (n > 10 || data.length < 80 + n * 34) return null;
  return Array.from({ length: n }, (_, i) => ({ address: new PublicKey(data.subarray(80 + i * 34, 112 + i * 34)), bps: data.readUInt16LE(112 + i * 34) }));
}

export async function readFeeSplit(c: Connection, mint: PublicKey): Promise<FeeSplit | null> {
  const config = pda(["sharing-config", mint], FEES);
  const vault = pda(["creator-vault", config], PUMP);
  const ammVault = ataOf(pda(["creator_vault", config], AMM));
  const pool = poolAddress(mint);
  const [[cfg, v, a, p, b], rent] = await Promise.all([c.getMultipleAccountsInfo([config, vault, ammVault, pool, pda(["bonding-curve", mint], PUMP)], "confirmed"), c.getMinimumBalanceForRentExemption(0)]);
  const shares = cfg?.owner.equals(FEES) ? decodeSplit(cfg.data, mint) : null;
  if (!shares) return null;
  const own = BigInt(Math.max(0, (v?.lamports ?? 0) - rent));
  // Newer trades leave the fee in the pool or the curve until it is swept, and the payout sweeps both.
  const kept = u64(p?.data, 279) + u64(b?.data, 125);
  return { config, shares, waiting: own + u64(a?.data, 64) + kept, pool };
}

/** The coin's main pool: index 0, opened by the coin's own pool authority. */
export function poolAddress(mint: PublicKey): PublicKey {
  const index = Buffer.alloc(2);
  return PublicKey.findProgramAddressSync([Buffer.from("pool"), index, pda(["pool-authority", mint], PUMP).toBuffer(), mint.toBuffer(), NATIVE_MINT.toBuffer()], AMM)[0];
}

const W = (pubkey: PublicKey) => ({ pubkey, isSigner: false, isWritable: true });
const R = (pubkey: PublicKey) => ({ pubkey, isSigner: false, isWritable: false });

/** Collect the fees from the curve and the pool, then pay every wallet in the split its share, all in one transaction. */
export function feePayoutIxs(payer: PublicKey, mint: PublicKey, split: FeeSplit): TransactionInstruction[] {
  const P = { pubkey: payer, isSigner: true, isWritable: true };
  const pumpEvents = pda(["__event_authority"], PUMP);
  const ammEvents = pda(["__event_authority"], AMM);
  const curve = pda(["bonding-curve", mint], PUMP);
  const vault = pda(["creator-vault", split.config], PUMP);
  const ammAuthority = pda(["creator_vault", split.config], AMM);
  const sweep = Buffer.from([32, 246, 191, 52, 8, 201, 73, 186]);
  return [
    ComputeBudgetProgram.setComputeUnitLimit({ units: 400_000 }),
    ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 50_000 }),
    new TransactionInstruction({ programId: PUMP, data: sweep, keys: [P, R(pda(["global"], PUMP)), R(mint), R(NATIVE_MINT), R(TOKEN_PROGRAM_ID), R(ASSOCIATED_TOKEN_PROGRAM_ID), R(SystemProgram.programId), W(curve), W(ataOf(curve)), W(vault), W(ataOf(vault)), R(pumpEvents), R(PUMP)] }),
    new TransactionInstruction({ programId: AMM, data: sweep, keys: [P, R(pda(["global_config"], AMM)), W(split.pool), R(NATIVE_MINT), R(TOKEN_PROGRAM_ID), W(ataOf(split.pool)), R(ammAuthority), W(ataOf(ammAuthority)), R(SystemProgram.programId), R(ASSOCIATED_TOKEN_PROGRAM_ID), R(ammEvents), R(AMM)] }),
    new TransactionInstruction({ programId: AMM, data: Buffer.from([1, 33, 78, 185, 33, 67, 44, 92]), keys: [P, R(NATIVE_MINT), R(TOKEN_PROGRAM_ID), R(SystemProgram.programId), R(ASSOCIATED_TOKEN_PROGRAM_ID), R(split.config), W(ammAuthority), W(ataOf(ammAuthority)), W(vault), W(ataOf(vault)), R(ammEvents), R(AMM)] }),
    new TransactionInstruction({ programId: PUMP, data: Buffer.from([255, 203, 19, 79, 244, 68, 8, 159, 0]), keys: [P, R(mint), R(curve), R(split.config), W(vault), R(SystemProgram.programId), R(pumpEvents), R(PUMP), W(ataOf(vault)), R(NATIVE_MINT), R(TOKEN_PROGRAM_ID), R(ASSOCIATED_TOKEN_PROGRAM_ID), ...split.shares.map((s) => W(s.address))] }),
  ];
}

export interface PoolState {
  pool: PublicKey;
  coins: PublicKey;
  sol: PublicKey;
  /** Coins and lamports that set the price. */
  coinReserve: bigint;
  solReserve: bigint;
  /** Where the trade pays pump.fun's own buyback part; read from the chain because pump.fun changes it. */
  feeAccount: PublicKey;
}

/** The coin's pool as it is now. */
export async function readPool(c: Connection, mint: PublicKey): Promise<PoolState> {
  const pool = poolAddress(mint);
  const [p, g] = await c.getMultipleAccountsInfo([pool, pda(["global_config"], AMM)], "confirmed");
  if (!p?.owner.equals(AMM) || p.data.length < 261 || !g?.owner.equals(AMM) || g.data.length < 675) throw new Error("the pool could not be read");
  const key = (d: Buffer, at: number) => new PublicKey(d.subarray(at, at + 32));
  if (!key(p.data, 43).equals(mint) || !key(p.data, 75).equals(NATIVE_MINT)) throw new Error("the pool is for other coins");
  const [coins, sol] = [key(p.data, 139), key(p.data, 171)];
  const [x, y] = await c.getMultipleAccountsInfo([coins, sol], "confirmed");
  // The reserves behind the price are the vault plus a signed correction for boosts and unswept fees.
  const correction = p.data.readBigUInt64LE(245) + (p.data.readBigInt64LE(253) << 64n);
  return { pool, coins, sol, coinReserve: u64(x?.data, 64), solReserve: u64(y?.data, 64) + correction, feeAccount: ataOf(key(g.data, 643)) };
}

/** Buy exactly `coins` for at most `maxSol` lamports, or fail. */
export function buyExactIx(user: PublicKey, mint: PublicKey, s: PoolState, coins: bigint, maxSol: bigint, coinProgram: PublicKey): TransactionInstruction {
  const data = Buffer.alloc(24);
  Buffer.from([184, 23, 238, 97, 103, 197, 211, 61]).copy(data);
  data.writeBigUInt64LE(coins, 8);
  data.writeBigUInt64LE(maxSol, 16);
  return new TransactionInstruction({ programId: AMM, data, keys: [W(s.pool), { pubkey: user, isSigner: true, isWritable: true }, R(pda(["global_config"], AMM)), R(mint), R(NATIVE_MINT), W(getAssociatedTokenAddressSync(mint, user, false, coinProgram)), W(ataOf(user)), W(s.coins), W(s.sol), R(coinProgram), R(TOKEN_PROGRAM_ID), R(SystemProgram.programId), W(pda(["user_volume_accumulator", user], AMM)), R(pda(["fee_config", AMM], FEES)), W(s.feeAccount), R(pda(["__event_authority"], AMM)), R(AMM)] });
}
