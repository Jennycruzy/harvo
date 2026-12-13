import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));

// Mainnet simulation tests: read-only, nothing is ever sent. They need CG_API_KEY and SOLANA_RPC_URL.
export default defineConfig({
  resolve: {
    alias: [
      { find: "server-only", replacement: here("./web/sim/server-only-stub.ts") },
      { find: /^@agent\//, replacement: here("./agent/") },
      { find: /^@\//, replacement: here("./web/") },
    ],
  },
  test: { include: ["tests/sim/*.test.ts", "web/sim/*.test.ts"], testTimeout: 90_000, hookTimeout: 90_000, fileParallelism: false },
});
