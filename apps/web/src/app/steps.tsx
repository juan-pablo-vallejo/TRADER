// A row of steps, each reached or not yet: where a job stands, and an invoice. Each is its
// icon and its words, with no tint, as every state that asks for nothing is; reached is never
// said by colour alone, and one not reached says so in words. The list is named for a screen
// reader by `label`, or by the heading `labelledBy` names.
import { StatusBadge } from "./status-badge";
import styles from "./steps.module.css";

export function Steps({
  steps,
  notYet,
  label,
  labelledBy,
}: {
  steps: readonly { key: string; label: string; reached: boolean }[];
  // "Not yet: Paid", in the screen's language.
  notYet: (label: string) => string;
  label?: string;
  labelledBy?: string;
}) {
  return (
    <ol className={styles.steps} aria-label={label} aria-labelledby={labelledBy}>
      {steps.map((step) => (
        <li
          key={step.key}
          data-step={step.key}
          data-reached={step.reached ? "yes" : "no"}
        >
          <StatusBadge
            plain
            tone={step.reached ? "done" : "neutral"}
            label={step.reached ? step.label : notYet(step.label)}
          />
        </li>
      ))}
    </ol>
  );
}
