"use client";

// One invoice: what it is, whose it is and for which job, on the band; then the page as the
// customer reads it, and beside it what is left to do with it. A draft is that page with
// fields in it (draft-editor.tsx); one that has its number shows none (issued.tsx).
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { blocking, codeOf, EmptyState, Failure, RefreshFailed } from "../../../failure";
import { useStrings } from "../../../i18n";
import { LoadingRows } from "../../../loading-rows";
import { Note } from "../../../note";
import { PageHeader } from "../../../page-header";
import { useTRPC } from "../../../trpc";
import { BackTo } from "../../way-back";
import { DraftEditor } from "./draft-editor";
import styles from "./invoice.module.css";
import { Issued } from "./issued";
import { Parts } from "./parts";
import { Said } from "./said";

export function InvoiceScreen({
  invoiceId,
  signInHref,
}: {
  invoiceId: string;
  signInHref: string;
}) {
  const { t, f } = useStrings();
  const s = t.invoices;
  const [said, setSaid] = useState<string | null>(null);
  // Once an act changes the page into another view (issued, voided), the control that did
  // it is gone: the focus goes to what it says, under the title, and the page scrolls to it.
  const saidAt = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (said !== null) saidAt.current?.focus();
  }, [said]);
  const trpc = useTRPC();
  const [deleting, setDeleting] = useState(false);
  const read = useQuery(
    trpc.invoice.read.queryOptions({ invoiceId }, { enabled: !deleting }),
  );
  const back = <BackTo list="/invoices" name={t.nav.invoices} record={invoiceId} />;
  if (read.isPending) {
    return (
      <>
        <PageHeader above={back} />
        <LoadingRows rows={6} />
      </>
    );
  }
  if (blocking([read]) !== undefined || read.data === undefined) {
    const gone = codeOf(read.error) === "FORBIDDEN";
    return (
      <>
        {gone && <title>{`${s.gone} · TRADER`}</title>}
        <PageHeader above={back} title={gone ? s.gone : undefined} focusTitle={gone} />
        {gone ? (
          <EmptyState text={t.fallback.notFoundBody} />
        ) : (
          <Failure
            error={read.error}
            signInHref={signInHref}
            onRetry={() => void read.refetch()}
          />
        )}
      </>
    );
  }
  const invoice = read.data;
  // In a narrow window what is owed and its day are on the band, in view as the page opens;
  // from 768 px up they begin the card of its steps (issued.tsx).
  const facts =
    invoice.state !== "issued"
      ? undefined
      : [
          { label: s.owed, value: f.money(invoice.owedCents, invoice.currency) },
          ...(invoice.dueOn === null
            ? []
            : [
                {
                  label: invoice.status === "overdue" ? s.status.overdue : s.due,
                  value: f.day(invoice.dueOn),
                  words: true,
                },
              ]),
        ];
  return (
    <Said.Provider value={setSaid}>
      <title>{`${
        invoice.number === null
          ? s.draftOf(invoice.job.name)
          : s.invoiceNo(invoice.number)
      } · ${t.nav.invoices} · TRADER`}</title>
      <PageHeader
        record
        above={back}
        title={invoice.number === null ? s.status.draft : s.invoiceNo(invoice.number)}
        under={
          <Parts
            of={[
              <Link key="customer" href={`/customers?customer=${invoice.customer.id}`}>
                {invoice.customer.name}
              </Link>,
              <Link key="job" href={`/jobs/${invoice.job.id}`}>
                {invoice.job.name}
              </Link>,
            ]}
          />
        }
        facts={facts}
        factsNarrow
        factsSmall
      />
      <RefreshFailed reads={[read]} />
      <div ref={saidAt} tabIndex={-1} className={styles.said}>
        <Note text={said} tone="saved" />
      </div>
      <div className={styles.invoice}>
        {invoice.state === "draft" ? (
          // What is typed stays the editor's own until it is saved: a refetch after a save
          // must not start it afresh and drop the note that said so.
          <DraftEditor
            key={invoice.id}
            invoice={invoice}
            signInHref={signInHref}
            deleting={deleting}
            stopReads={setDeleting}
          />
        ) : (
          <Issued key={invoice.id} invoice={invoice} />
        )}
      </div>
    </Said.Provider>
  );
}
