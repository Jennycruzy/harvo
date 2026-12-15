import { Page } from "@/components/Shell";
import { PortfolioView } from "@/components/Portfolio";
import { OwnWork } from "@/components/OwnWork";
import { Permissions } from "@/components/Permissions";

export const dynamic = "force-dynamic";

export default function AppHome() {
  return (
    <Page title="Your coins below cost" lead="Connect a wallet, or paste any address to look. Costs and prices come from CoinGecko.">
      <OwnWork />
      <PortfolioView />
      <Permissions />
    </Page>
  );
}
