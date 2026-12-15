"use client";
import { useId, useState, type ReactNode } from "react";

/**
 * The landing picture has two tabs. The real harvest comes first, so the first big number a visitor sees is one that happened.
 * Both panels are drawn on the server; the second is only hidden until it is picked.
 */
export function HeroTabs({ real, realLabel, simulated, simulatedLabel }: { real: ReactNode; realLabel: string; simulated: ReactNode; simulatedLabel: string }) {
  const [tab, setTab] = useState<"real" | "sim">("real");
  const id = useId();
  const tabs = [["real", realLabel], ["sim", simulatedLabel]] as const;
  return (
    <div>
      <div role="tablist" aria-label="What the landing picture shows" className="mb-3 grid grid-cols-2 gap-2">
        {tabs.map(([k, label]) => (
          <button
            key={k}
            role="tab"
            type="button"
            id={`${id}-${k}`}
            aria-selected={tab === k}
            aria-controls={`${id}-${k}-panel`}
            onClick={() => setTab(k)}
            className={`rounded-2xl border px-3 py-2.5 text-left text-sm font-bold leading-tight transition-colors ${tab === k ? "border-cobalt bg-cobalt text-white" : "border-line bg-white text-ink"}`}
          >
            {label}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`${id}-real-panel`} aria-labelledby={`${id}-real`} hidden={tab !== "real"}>{real}</div>
      <div role="tabpanel" id={`${id}-sim-panel`} aria-labelledby={`${id}-sim`} hidden={tab !== "sim"}>{simulated}</div>
    </div>
  );
}
