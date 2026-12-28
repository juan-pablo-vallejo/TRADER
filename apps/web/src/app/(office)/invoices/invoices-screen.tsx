"use client";

// The invoice list, on the shared table: number, customer, job, the day issued, the day
// due, the balance and the status (contract/invoice-status.ts names it; the server answers
// it), a badge until the invoice is paid or void (status-look.ts), with Not sent beside it
// in plain words where something is owed and no email has gone (invoices-view.ts). Drafts,
// Outstanding, Overdue and Paid are presets in the address.
// The band says what is outstanding, what is overdue and what was paid this month, the
// server's figures. Drafts come first, then the issued by number, newest first, each one a
// link to its invoice. The header's action starts a draft for a jobsite — its customer is the
// jobsite's — under an id minted here for that jobsite, so a start sent again is the same
// draft, and opens it.
import { OUTSTANDING } from "@trader/api/contract";
import { useMutation, useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";

import { uuidv7 } from "../../uuidv7";
import controls from "../../controls.module.css";
import { jobOption } from "../../format";
import { DataTable, type Column } from "../../data-table";
import { blocking, Failure, RefreshFailed } from "../../failure";
import { Field } from "../../field";
import { Note } from "../../note";
import { PageHeader } from "../../page-header";
import { PanelFoot } from "../../panel-foot";
import { SidePanel } from "../../side-panel";
import { LoadingRows } from "../../loading-rows";
import { useStrings } from "../../i18n";
import { StatusBadge } from "../../status-badge";
import { INVOICE_LOOK } from "../../status-look";
import { useTRPC } from "../../trpc";
import { useCompanyZone } from "../../use-company-zone";
import { useAsked, useUrlFilters } from "../../use-url-filters";
import styles from "./invoices.module.css";
import { notSent } from "./invoices-view";
import { WriteButton } from "../../write-button";
import table from "../../table.module.css";

function NewDraft({
  onStarted,
  jobs,
}: {
  // The draft there is: the page goes on to it.
  onStarted: (id: string) => void;
  jobs: { id: string; name: string; status: "open" | "complete" | "archived" }[];
}) {
  const { t } = useStrings();
  const s = t.invoices;
  const trpc = useTRPC();
  const formId = useId();
  const [jobId, setJobId] = useState("");
  const [note, setNote] = useState<string | null>(null);
  // The draft's id: made for the job chosen and kept while it is the same, so a retry after
  // a lost answer is the same draft; another job, or a conflict, takes a new one.
  const minted = useRef<{ jobId: string; id: string } | null>(null);
  const create = useMutation(
    trpc.invoice.create.mutationOptions({
      onSuccess: (answer, asked) => {
        if (answer.result === "rejected") {
          setNote(t.requestFailed);
          return;
        }
        onStarted(asked.id);
      },
      onError: () => setNote(t.requestFailed),
    }),
  );
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setNote(null);
    if (minted.current?.jobId !== jobId) minted.current = { jobId, id: uuidv7() };
    create.mutate(
      { ...minted.current, currency: "USD" },
      {
        onSuccess: (answer) => {
          if (answer.result === "rejected") minted.current = null;
        },
      },
    );
  };
  return (
    <form id={formId} onSubmit={submit} aria-label={s.newDraft}>
      <Field id="invoice-job" label={s.job}>
        <select
          id="invoice-job"
          className={controls.select}
          required
          value={jobId}
          onChange={(e) => setJobId(e.target.value)}
        >
          <option value="">{s.chooseJob}</option>
          {jobs.map((j) => (
            <option key={j.id} value={j.id}>
              {jobOption(j.name, j.status, t)}
            </option>
          ))}
        </select>
      </Field>
      <PanelFoot note={<Note text={note} />}>
        <WriteButton
          type="submit"
          form={formId}
          className={controls.primary}
          pending={create.isPending}
        >
          {s.start}
        </WriteButton>
      </PanelFoot>
    </form>
  );
}

type Rows = NonNullable<ReturnType<typeof useInvoices>["data"]>["items"];
type Row = Rows[number];

function useInvoices() {
  const trpc = useTRPC();
  return useQuery(trpc.invoice.list.queryOptions());
}

// Which invoices are shown, in the address.
// `done=removed`: the draft this page came from was deleted, and the list says so once.
const INVOICE_FILTERS = { show: "all", done: "" };
const PRESETS = ["all", "drafts", "outstanding", "overdue", "paid"] as const;
type Preset = (typeof PRESETS)[number];

const shows = (preset: Preset, row: Row): boolean =>
  preset === "all"
    ? true
    : preset === "drafts"
      ? row.status === "draft"
      : preset === "outstanding"
        ? OUTSTANDING.includes(row.status)
        : row.status === preset;

// What is behind the band's fact, each figure the server's (`invoice.totals`): the overdue
// part of what is outstanding, and what was paid this month. A currency is never added to
// another, so each figure is one amount per currency. It is drawn in both its places and the
// styles show one: in the band, whose height holds it whatever it says, and in a narrow
// window under the list's sentence.
function Figures({ className }: { className: string | undefined }) {
  const { t, f } = useStrings();
  const s = t.invoices.figures;
  const trpc = useTRPC();
  const totals = useQuery(trpc.invoice.totals.queryOptions());
  // Their line's room is held while they are on their way, and the line always has something
  // to say once they come.
  const drawn = `${styles.figures} ${className}`;
  if (!totals.isSuccess) {
    return (
      <p className={drawn} data-figures aria-hidden="true">
        &nbsp;
      </p>
    );
  }
  const said = (rows: { currency: string; cents: number }[]) =>
    rows.map((r) => f.money(r.cents, r.currency)).join(" + ");
  const { outstanding, overdue, paidThisMonth } = totals.data;
  const parts = [
    overdue.length > 0 ? s.overdue(said(overdue)) : null,
    paidThisMonth.length > 0 ? s.paidThisMonth(said(paidThisMonth)) : null,
  ].filter((part) => part !== null);
  return (
    <p className={drawn} data-figures>
      {parts.length > 0
        ? parts.join(" · ")
        : outstanding.length > 0
          ? s.nothingBehind
          : s.nothing}
    </p>
  );
}

export function InvoicesScreen({ signInHref }: { signInHref: string }) {
  const { t, f } = useStrings();
  const s = t.invoices;
  const trpc = useTRPC();
  const zone = useCompanyZone();
  const list = useInvoices();
  const jobs = useQuery(trpc.job.list.queryOptions());
  const totals = useQuery(trpc.invoice.totals.queryOptions());
  // The form that starts a draft: its button's, and the command menu's New invoice.
  const asked = useAsked("invoice");
  const [filters, setFilters] = useUrlFilters(INVOICE_FILTERS);
  // Said once, then dropped from the address, so a reload does not say it again.
  const [done] = useState(() => (filters.done === "removed" ? s.removed : null));
  useEffect(() => {
    if (filters.done !== "") setFilters({ done: "" });
  }, [filters.done, setFilters]);
  const preset: Preset = (PRESETS as readonly string[]).includes(filters.show)
    ? (filters.show as Preset)
    : "all";
  const ready = list.data !== undefined && jobs.data !== undefined;
  const failed = blocking([list, jobs]);
  const add = () => asked.show();
  const columns: Column<Row>[] = [
    {
      key: "number",
      header: s.number,
      cell: (i) => (
        <Link className={`${table.rowLink} ${table.whole}`} href={`/invoices/${i.id}`}>
          {i.number === null ? s.states.draft : s.invoiceNo(i.number)}
        </Link>
      ),
    },
    { key: "customer", header: s.customer, cell: (i) => i.customer.name },
    {
      key: "job",
      header: s.job,
      under: { column: "customer", named: t.both.customerJob },
      cell: (i) => <Link href={`/jobs/${i.job.id}`}>{i.job.name}</Link>,
    },
    {
      key: "issued",
      header: s.issuedOn,
      wideOnly: true,
      // As a number: stacked on a phone, a day is then read with its column's name.
      number: true,
      empty: (i) => i.issuedAt === null,
      cell: (i) => (i.issuedAt === null ? "" : f.dayOf(i.issuedAt, zone)),
    },
    {
      key: "due",
      header: s.due,
      under: {
        column: "number",
        named: t.both.numberDue,
        cell: (i) => (i.dueOn === null ? "" : s.dueOn(f.day(i.dueOn))),
      },
      number: true,
      empty: (i) => i.dueOn === null,
      cell: (i) => (i.dueOn === null ? "" : f.day(i.dueOn)),
    },
    {
      key: "balance",
      header: s.balance,
      number: true,
      // A draft and a void invoice owe nothing: what a draft would come to is its total.
      cell: (i) => f.money(i.state === "draft" ? i.totalCents : i.owedCents, i.currency),
    },
    {
      key: "status",
      header: s.statusHeader,
      cell: (i) => (
        <span className={styles.marks}>
          <StatusBadge {...INVOICE_LOOK[i.status]} label={s.status[i.status]} />
          {notSent(i) && <StatusBadge {...INVOICE_LOOK.not_sent} label={s.notSent} />}
        </span>
      ),
    },
  ];
  return (
    <>
      <PageHeader
        title={s.title}
        beside={<Figures className={styles.inBand} />}
        lead={s.explain}
        beneath={<Figures className={styles.underLead} />}
        // The band's fact, as Hours' total is: the money outstanding, one amount per
        // currency, and the office's zero when there is none.
        factPending={totals.isPending}
        fact={
          totals.data === undefined
            ? undefined
            : {
                label: s.presets.outstanding,
                value:
                  totals.data.outstanding.length > 0
                    ? totals.data.outstanding
                        .map((r) => f.money(r.cents, r.currency))
                        .join(" + ")
                    : f.money(0, list.data?.items[0]?.currency ?? "USD"),
              }
        }
        // The filters share the action's row, from the first load on: the list comes in
        // under them.
        actions={
          <div className={controls.presets} role="group" aria-label={t.show}>
            {PRESETS.map((p) => (
              <button
                key={p}
                type="button"
                className={controls.secondary}
                data-word={s.presets[p]}
                aria-pressed={preset === p}
                onClick={() => setFilters({ show: p })}
              >
                {s.presets[p]}
              </button>
            ))}
          </div>
        }
        action={{
          label: s.newDraft,
          opens: "invoice",
          held: !ready,
          onOpen: add,
        }}
      />
      <Note text={done} tone="saved" />
      <RefreshFailed reads={[list, jobs]} />
      {asked.open && ready && jobs.data !== undefined && (
        <SidePanel
          title={s.newDraft}
          sub={s.newDraftExplain}
          opensFrom="invoice"
          keys={asked.keys}
          onClose={asked.close}
        >
          <NewDraft jobs={jobs.data} onStarted={(id) => asked.goOn(`/invoices/${id}`)} />
        </SidePanel>
      )}
      {list.isPending || jobs.isPending ? (
        <LoadingRows names two />
      ) : failed !== undefined || !ready ? (
        <Failure
          error={failed?.error}
          signInHref={signInHref}
          onRetry={() => void failed?.refetch()}
        />
      ) : (
        <>
          {list.data.truncated && (
            <Note text={s.truncated(list.data.items.length)} tone="info" />
          )}
          <DataTable
            caption={s.title}
            columns={columns}
            rows={list.data.items.filter((row) => shows(preset, row))}
            rowKey={(i) => i.id}
            empty={list.data.items.length === 0 ? s.none : s.noneHere}
            // None yet: the way on is the first. A filter that leaves none: every invoice.
            emptyAction={
              list.data.items.length === 0 ? (
                <button type="button" className={controls.secondary} onClick={add}>
                  {s.firstDraft}
                </button>
              ) : (
                <button
                  type="button"
                  className={controls.secondary}
                  onClick={() => setFilters({ show: "all" })}
                >
                  {t.showAll}
                </button>
              )
            }
          />
        </>
      )}
    </>
  );
}
