"use client";

// One invoice: what it is, whose it is and for which job, on the band; then the page as the
// customer reads it, and beside it what is left to do with it. A draft is that page with
// fields in it (draft-editor.tsx); one that has its number shows none (issued.tsx).
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import {
  codeOf,
  EmptyState,
  Failure,
  RefreshFailed,
  useBlocking,
} from "../../../failure";
import { useStrings } from "../../../i18n";
import { useSayNo } from "../../../late-words";
import { LoadingRows } from "../../../loading-rows";
import { answered } from "../../../new-id";
import { Note } from "../../../note";
import { PageHeader } from "../../../page-header";
import { StatusBadge } from "../../../status-badge";
import { INVOICE_LOOK } from "../../../status-look";
import { useTRPC } from "../../../trpc";
import { Parts } from "../../parts";
import { BackTo } from "../../way-back";
import { DraftEditor } from "./draft-editor";
import styles from "./invoice.module.css";
import { Issued } from "./issued";
import { Said } from "./said";

export function InvoiceScreen({ invoiceId }: { invoiceId: string }) {
  const { t, f } = useStrings();
  const s = t.invoices;
  // Opened, a draft is known to be there: the next one for its job is another.
  useEffect(() => answered("draft", invoiceId), [invoiceId]);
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
  const failed = useBlocking([read]);
  // The page's, not its view's: a draft that turns out to be issued shows what became of it.
  const sayNo = useSayNo();
  // The list, where it was read before, knows its number, whose it is and for which job.
  const list = useQuery(trpc.invoice.list.queryOptions(undefined, { enabled: false }));
  const back = <BackTo list="/invoices" name={t.nav.invoices} record={invoiceId} />;
  type Known = NonNullable<typeof list.data>["items"][number];
  const headOf = (
    invoice: Pick<Known, "number" | "state" | "status" | "customer" | "job" | "dueOn">,
    // None while the page is read: its place is kept.
    owed?: string,
  ) => ({
    record: true,
    title: invoice.number === null ? s.status.draft : s.invoiceNo(invoice.number),
    // The one state said beside the title: the others are the steps'.
    badge: invoice.status === "overdue" && (
      <StatusBadge {...INVOICE_LOOK.overdue} label={s.status.overdue} />
    ),
    under: (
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
    ),
    // In a narrow window what is owed and its day are on the band, in view as the page
    // opens; from 768 px up they begin the card of its steps (issued.tsx).
    facts:
      invoice.state !== "issued"
        ? []
        : [
            { label: s.owed, value: owed ?? "", awaited: owed === undefined },
            ...(invoice.dueOn === null
              ? []
              : [{ label: s.due, value: f.day(invoice.dueOn), words: true }]),
          ],
    factsNarrow: true,
    factsSmall: true,
  });
  if (failed === undefined && read.isPending) {
    const known = list.data?.items.find((invoice) => invoice.id === invoiceId);
    return (
      <>
        <PageHeader
          above={back}
          {...(known === undefined
            ? { titles: <h1 className="visually-hidden">{t.command.kinds.invoice}</h1> }
            : headOf(known))}
        />
        <LoadingRows rows={6} />
      </>
    );
  }
  if (failed !== undefined || read.data === undefined) {
    const gone = codeOf(failed?.error) === "FORBIDDEN";
    return (
      <>
        {gone && <title>{`${s.gone} · TRADER`}</title>}
        <PageHeader
          above={back}
          title={gone ? s.gone : t.command.kinds.invoice}
          focusTitle={gone}
        />
        {gone ? (
          <EmptyState text={t.fallback.notFoundBody} />
        ) : (
          <Failure error={failed?.error} onRetry={() => failed?.again()} />
        )}
      </>
    );
  }
  const invoice = read.data;
  return (
    <Said.Provider value={setSaid}>
      <title>{`${
        invoice.number === null
          ? s.draftOf(invoice.job.name)
          : s.invoiceNo(invoice.number)
      } · ${t.nav.invoices} · TRADER`}</title>
      <PageHeader
        above={back}
        {...headOf(invoice, f.money(invoice.owedCents, invoice.currency))}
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
            deleting={deleting}
            stopReads={setDeleting}
            sayNo={sayNo}
          />
        ) : (
          <Issued key={invoice.id} invoice={invoice} sayNo={sayNo} />
        )}
      </div>
    </Said.Provider>
  );
}
