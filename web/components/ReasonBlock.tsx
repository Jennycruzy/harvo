import { REASON_LABEL, type Reason } from "@agent/reason";

/** The plain-English reason for an outcome, with how it was written. Shown only when the record has one. */
export function ReasonBlock({ reason }: { reason?: Reason | null }) {
  if (!reason) return null;
  return (
    <p className="mt-2 rounded-2xl bg-white p-3 text-sm">
      <strong>Why.</strong> {reason.text}
      <span className="mt-1 block text-muted">{REASON_LABEL(reason)}. It explains the decision; the rules made it.</span>
    </p>
  );
}
