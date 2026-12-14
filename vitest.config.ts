import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@agent": fileURLToPath(new URL("./agent", import.meta.url)) } },
  test: { include: ["tests/*.test.ts"], testTimeout: 15_000 },
});
