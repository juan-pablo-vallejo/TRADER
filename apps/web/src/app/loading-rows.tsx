// A first load: placeholder rows where the list will be, so the screen keeps its shape and
// nothing jumps when the rows arrive. Only ever a first load: a screen visited before opens
// on what it last showed (query-client.ts). The bars are decoration; a screen reader hears
// one word. They do not pulse: nothing here moves but a change of state. `names`: the rows
// of a table, under the line its columns' names will stand on; `two`: and each row will hold
// two lines in a window under 1,024 px (data-table.tsx, `under`).
import styles from "./controls.module.css";
import { useStrings } from "./i18n";

export function LoadingRows({
  rows = 5,
  names = false,
  two = false,
}: {
  rows?: number;
  names?: boolean;
  two?: boolean;
}) {
  const { t } = useStrings();
  return (
    <div
      className={`${styles.loadingRows} ${two ? styles.loadingTwo : ""}`}
      role="status"
      aria-label={t.loadingRows}
    >
      {names && <div className={styles.loadingNames} aria-hidden="true" />}
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className={styles.loadingRow} aria-hidden="true">
          <span />
          <span />
        </div>
      ))}
    </div>
  );
}
