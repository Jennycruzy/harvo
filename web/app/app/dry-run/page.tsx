import { Page } from "@/components/Shell";
import { DryRunView } from "@/components/DryRun";
import { SAMPLE_WALLETS } from "@/lib/samples";

export default function DryRunPage() {
  return (
    <Page title="Try it on any wallet" lead="No money, no key, no connection. Paste an address and Harvo simulates the real transaction on mainnet.">
      <DryRunView samples={SAMPLE_WALLETS} />
    </Page>
  );
}
