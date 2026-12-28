// A few facts on one line with a dot between them: whose an invoice is, a payment's amount,
// day and method. Where they take another line the dot between them goes, so no line begins
// or ends with one (invoice.module.css). A fact that is null is left out.
import { Fragment, type ReactNode } from "react";

import styles from "./invoice.module.css";

export function Parts({ of }: { of: readonly ReactNode[] }) {
  return (
    <span className={styles.parts}>
      {of
        .filter((part) => part !== null)
        .map((part, i) => (
          <Fragment key={i}>
            {/* Read apart by a screen reader, and in what is copied. */}
            {i > 0 && " "}
            <span>{part}</span>
          </Fragment>
        ))}
    </span>
  );
}
