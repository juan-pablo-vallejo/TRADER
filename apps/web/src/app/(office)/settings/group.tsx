import type { ReactNode } from "react";

import styles from "./settings.module.css";

// A group of settings: its name, and what it is for, beside its card where the window has the
// room, over it where it has not.
export function Group({
  id,
  name,
  line,
  children,
}: {
  id: string;
  name: string;
  line?: string;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className={styles.group}>
      <div className={styles.names}>
        <h2 id={id} className="heading">
          {name}
        </h2>
        {line !== undefined && <p className="secondary">{line}</p>}
      </div>
      <div className={styles.held}>{children}</div>
    </section>
  );
}
