// An invoice as the customer reads it: who it is from and who it is to, its job and the day it
// is due, its lines and what they come to. An issued one says what was printed at issue
// (issued.tsx); a draft is the same page with fields in it (draft-editor.tsx).
import type { ReactNode } from "react";

import { useStrings } from "../../../i18n";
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
