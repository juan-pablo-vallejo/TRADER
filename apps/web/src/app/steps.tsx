// The mark of one step of a record, where a job stands (job-screen.tsx) and an invoice
// (issued.tsx): a check once it is done, a cross where it was refused, a dot on one that is
// over, a ring on one still to come. Never the colour alone: the words beside it say the same,
// and a screen reader is told "Done" or "Not yet".
import { ToneIcon } from "./status-badge";

export type StepIs = "done" | "next" | "later" | "refused" | "over";

export function StepMark({ is }: { is: StepIs }) {
  if (is === "done") return <ToneIcon tone="done" size={16} />;
  if (is === "refused") return <ToneIcon tone="problem" size={16} />;
  if (is === "over") return <ToneIcon tone="neutral" size={16} />;
  return (
    <svg width={16} height={16} viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      <circle cx={8} cy={8} r={4} fill="none" stroke="currentColor" strokeWidth={2} />
    </svg>
  );
}
