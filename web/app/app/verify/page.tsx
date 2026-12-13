import { Page } from "@/components/Shell";
import { VerifyView } from "@/components/VerifyView";

export default function VerifyPage() {
  return (
    <Page title="Verify the record" lead="Recompute every run's hash, check that each links to the one before, and read each run's receipt on Solana.">
      <VerifyView />
    </Page>
  );
}
