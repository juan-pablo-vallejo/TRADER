// An invoice as the customer reads it: who it is from and who it is to, its job and the day it
// is due, its lines and what they come to. An issued one says what was printed at issue
// (issued.tsx); a draft is the same page with fields in it (draft-editor.tsx).
import { Fragment, type ReactNode } from "react";

import { useStrings } from "../../../i18n";
import { useNarrow } from "../../../use-wide";
import styles from "./invoice.module.css";

type Party = {
  // Undefined while it is still being read.
  name: string | undefined;
  address?: string | null | undefined;
  // A company's telephone and email.
  reach?: readonly (string | null | undefined)[];
};

function Who({
  label,
  party,
  children,
}: {
  label: string;
  party: Party;
  children?: ReactNode;
}) {
  const lines = [party.address, ...(party.reach ?? [])].filter(
    (line) => line !== null && line !== undefined && line !== "",
  );
  return (
    <div className={styles.fact}>
      <p className="secondary">{label}</p>
      <p className="body-strong">{party.name ?? "\u00a0"}</p>
      {lines.map((line, i) => (
        <p key={i} className={`secondary ${styles.lines}`}>
          {line}
        </p>
      ))}
      {children}
    </div>
  );
}

export function PageHead({
  title,
  under,
  from,
  lacks,
  billTo,
  job,
  due,
}: {
  title: string;
  under: string;
  from: Party;
  // What the company has not given yet, under its name.
  lacks?: ReactNode;
  billTo: Party;
  job: string;
  due: ReactNode;
}) {
  const { t } = useStrings();
  const s = t.invoices;
  return (
    <>
      <div className={styles.head}>
        <Who label={s.page.from} party={from}>
          {lacks}
        </Who>
        <div className={styles.titled}>
          <p className="title">{title}</p>
          <p className="secondary">{under}</p>
        </div>
      </div>
      <div className={styles.whose}>
        <Who label={s.page.billTo} party={billTo} />
        <div className={styles.fact}>
          <p className="secondary">{s.job}</p>
          <p className="body">{job}</p>
        </div>
        {due}
      </div>
    </>
  );
}

// The page's parts in the order they are read. It prints whose it is, its lines and what
// they come to. In a narrow window the lines, which are the work, go first and whose it is
// last, each a card on the page's ground. The style has them so from the first draw
// (`.whoseCard`), and the markup follows it, so the keyboard and a screen reader go the way
// the eye does.
export function PageParts({
  head,
  count,
  lines,
  hours,
  sums,
}: {
  head: ReactNode;
  // How many lines there are.
  count: number;
  lines: ReactNode;
  // In a narrow window, what a draft's lines are made from.
  hours?: ReactNode;
  // What a draft's lines come to; an issued one's stand with its lines.
  sums?: ReactNode;
}) {
  const { t } = useStrings();
  const whose = (
    <div key="whose" className={styles.whoseCard}>
      {head}
    </div>
  );
  const work = (
    <div key="work">
      <h2 className={`heading ${styles.linesName}`}>
        {t.invoices.lines} <span className="secondary">{count}</span>
      </h2>
      {lines}
    </div>
  );
  const from = <Fragment key="hours">{hours}</Fragment>;
  const come = <Fragment key="sums">{sums}</Fragment>;
  return useNarrow() ? [work, from, come, whose] : [whose, work, come];
}

// What the lines come to, under the column of their amounts. `tax`: the amount, or a draft's
// field for it.
export function Totals({
  subtotal,
  tax,
  total,
  typed = false,
}: {
  subtotal: string;
  tax: ReactNode;
  total: string;
  // Beside a field, a figure ends where what is typed in it does.
  typed?: boolean;
}) {
  const { t } = useStrings();
  const s = t.invoices;
  return (
    <div className={`${styles.totals} ${typed ? styles.typed : ""}`}>
      <p className="body">
        <span>{s.subtotal}</span>
        <span>{subtotal}</span>
      </p>
      {typeof tax === "string" ? (
        <p className="body">
          <span>{s.tax}</span>
          <span>{tax}</span>
        </p>
      ) : (
        tax
      )}
      <p className={`heading ${styles.grand}`}>
        <span>{s.total}</span>
        <span>{total}</span>
      </p>
    </div>
  );
}
