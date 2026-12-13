import { Page } from "@/components/Shell";
import { SetupView } from "@/components/Setup";
import { BlinkLinks } from "@/components/BlinkLinks";
import { Permissions } from "@/components/Permissions";

export default function SetupPage() {
  return (
    <Page title="Set up the agent" lead="Pick the coins, set your rules, and sign one capped permission in your own wallet.">
      <SetupView />
      <Permissions />
      <BlinkLinks />
    </Page>
  );
}
