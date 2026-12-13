import { Page } from "@/components/Shell";
import { PortfolioView } from "@/components/Portfolio";
import { Permissions } from "@/components/Permissions";

export default function AppHome() {
  return (
    <Page title="Your coins below cost" lead="Connect a wallet, or paste any address to look. Costs and prices come from CoinGecko.">
      <PortfolioView />
      <Permissions />
    </Page>
  );
}
