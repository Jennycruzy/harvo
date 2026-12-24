"use client";
import { useState, type ReactNode } from "react";

/** The first few items of a long list, with a button that brings the next ones. */
export function ShowMore({ items, first, step = first }: { items: ReactNode[]; first: number; step?: number }) {
  const [shown, setShown] = useState(first);
  const left = items.length - shown;
  return (
    <>
      {items.slice(0, shown)}
      {left > 0 ? <button type="button" className="btn btn-quiet" onClick={() => setShown((n) => n + step)}>Show {Math.min(step, left)} more</button> : null}
    </>
  );
}
