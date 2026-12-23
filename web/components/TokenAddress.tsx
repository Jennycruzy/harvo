"use client";
import { useEffect, useRef, useState } from "react";

const ADDRESS = "4axr3zpW9fAcELMQrGhoTpigqQNZMgAsxkLivQT8pump";

/** The $HARVO contract address in full, with a copy button. */
export function TokenAddress() {
  const [label, setLabel] = useState("Copy");
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  async function copy() {
    let next = "Copied";
    try {
      await navigator.clipboard.writeText(ADDRESS);
    } catch {
      next = "Copy failed";
    }
    setLabel(next);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setLabel("Copy"), 2000);
  }
  return (
    <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm" data-testid="token-address">
      <span className="min-w-0"><b>$HARVO CA:</b> <code className="break-all">{ADDRESS}</code></span>
      <button type="button" onClick={copy} aria-label="Copy the $HARVO contract address" className="btn btn-quiet" style={{ minHeight: 36, padding: "0 16px", fontSize: 14 }}>
        <span aria-live="polite">{label}</span>
      </button>
    </div>
  );
}
