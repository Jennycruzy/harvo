import { Page } from "@/components/Shell";
import { SetupView } from "@/components/Setup";
import { BlinkLinks } from "@/components/BlinkLinks";
import { LiveGrant } from "@/components/LiveGrant";
import { loadLiveGrant } from "@/lib/server/data";
import { chainBudgets } from "@/lib/server/budget";
import { PackModes } from "@/components/PackModes";
import { Permissions } from "@/components/Permissions";

export const revalidate = 60;

export default async function SetupPage() {
  const grant = await loadLiveGrant().catch(() => null);
  const chain = grant ? await chainBudgets(grant).catch(() => ({})) : {};
  return (
    <Page title="Set up the agent" lead="Pick the coins, set your rules, and sign one capped permission in your own wallet.">
      <section className="mb-8" aria-labelledby="modes">
        <h2 id="modes" className="text-2xl font-black tracking-tight">Two modes, by where you pay tax</h2>
        <div className="mt-3"><PackModes onSetup /></div>
      </section>
      <SetupView live={<LiveGrant file={grant} chain={chain} />} />
      <Permissions />
      <BlinkLinks />
    </Page>
  );
}
