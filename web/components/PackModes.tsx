/** The two ways the agent can work, side by side, so a reader outside the US sees theirs without reading the limits. */
export function PackModes({ onSetup = false }: { onSetup?: boolean }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2" data-pack-modes>
      <div className="card-line">
        <h3 className="text-lg font-extrabold">United States: same coin, at once</h3>
        <p className="mt-1 text-muted">Sells the coin and buys the same coin back in one transaction. This is the default.</p>
      </div>
      <div className="card-line">
        <h3 className="text-lg font-extrabold">UK, Canada and Australia: the 31-day mode</h3>
        <p className="mt-1 text-muted">Sells the coin into USDC now, and the agent buys the coin back after 31 days. It needs a second, USDC permission in the same signature. {onSetup ? "Pick your country below, under Tax country, and it is chosen for you." : "Pick your country on the setup page and it is chosen for you."} Not tax advice.</p>
      </div>
    </div>
  );
}
