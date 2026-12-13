import { defineConfig } from "vitest/config";

// Mainnet simulation tests: read-only, nothing is ever sent. They need CG_API_KEY and SOLANA_RPC_URL.
export default defineConfig({
  test: { include: ["tests/sim/*.test.ts"], testTimeout: 90_000, hookTimeout: 90_000, fileParallelism: false },
});
