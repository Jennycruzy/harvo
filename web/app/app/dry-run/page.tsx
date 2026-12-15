import { Page } from "@/components/Shell";
import { DryRunView } from "@/components/DryRun";
import { RealHarvest, realCoin } from "@/components/RealHarvest";
import { SAMPLE_WALLETS } from "@/lib/samples";
import saved from "@/lib/sample-results.json";
import { holderHarvestRun } from "@/lib/server/holder";
import { statesFor } from "@/lib/server/landing";
import type { DryRunResult } from "@/lib/server/dryrun";

export const revalidate = 60;

export default async function DryRunPage() {
  const run = await holderHarvestRun();
  const states = run ? await statesFor([run]).catch(() => ({})) : {};
  const real = run && realCoin(run, states) ? <RealHarvest run={run} states={states} /> : undefined;
  return (
    <Page title="Try it on any wallet" lead="No money, no key, no connection. Paste an address and Harvo simulates the real transaction on mainnet.">
      <DryRunView samples={SAMPLE_WALLETS} saved={saved as unknown as Record<string, DryRunResult>} real={real} />
    </Page>
  );
}
