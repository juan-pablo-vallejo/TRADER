// A first load outside a table (data-table.tsx draws its own): placeholder rows where the
// content will be, so the screen keeps its shape and nothing jumps when it arrives. Only ever
// a first load: a screen visited before opens on what it last showed (query-client.ts). The
// bars are decoration; a screen reader hears one word. Their ground stands from the first
// frame, and they come in after a moment, so a quick answer shows none
// (controls.module.css, `[data-bar]`).
import styles from "./controls.module.css";
import { useStrings } from "./i18n";

// The two bars of one row.
export function Bars() {
  return (
    <div className={styles.loadingRow} aria-hidden="true">
      <span data-bar />
      <span data-bar />
    </div>
  );
}

export function LoadingRows({ rows = 5 }: { rows?: number }) {
  const { t } = useStrings();
  return (
    <div className={styles.loadingRows} role="status" aria-label={t.loadingRows}>
      {Array.from({ length: rows }, (_, i) => (
        <Bars key={i} />
      ))}
    </div>
  );
}
