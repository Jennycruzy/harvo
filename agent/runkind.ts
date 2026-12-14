/** Runs before this number were started by hand while the agent was being set up. From it on, a timer runs the agent. */
export const FIRST_TIMED_RUN = 9;

export interface RunKind {
  kind: "setup" | "timed";
  label: string;
}

/** How a run came about, for display. The record itself is never changed. */
export const runKind = (n: number): RunKind =>
  n < FIRST_TIMED_RUN ? { kind: "setup", label: "Setup day: started by hand while testing" } : { kind: "timed", label: "Every 30 minutes on its own" };

/** One sentence on how runs began, the same wherever it is shown. */
export const TIMER_NOTE = `Runs 1 to ${FIRST_TIMED_RUN - 1} were started by hand while the agent was being set up. From run ${FIRST_TIMED_RUN} on, a timer runs the agent every 30 minutes on its own.`;
