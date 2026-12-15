import { Page } from "@/components/Shell";
import { DryRunView } from "@/components/DryRun";
import { SAMPLE_WALLETS } from "@/lib/samples";
import saved from "@/lib/sample-results.json";
import type { DryRunResult } from "@/lib/server/dryrun";

export default function DryRunPage() {
  return (
    <Page title="Try it on any wallet" lead="No money, no key, no connection. Paste an address and Harvo simulates the real transaction on mainnet.">
      <DryRunView samples={SAMPLE_WALLETS} saved={saved as unknown as Record<string, DryRunResult>} />
    </Page>
  );
}
