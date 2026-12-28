"use client";

// The invoice list, on the shared table: number, customer, job, the day issued, the day
// due, the balance and the status (contract/invoice-status.ts names it; the server answers
// it), a badge until the invoice is paid or void (status-look.ts), with Not sent beside it
// in plain words where something is owed and no email has gone (invoices-view.ts). Drafts,
// Outstanding, Overdue and Paid are presets in the address.
// The band says what is owed, what is overdue and what was paid this month, the server's
// figures (`invoice.totals`) and never a sum of the list, which stops at a number of rows.
// Drafts come first, then the issued by number, newest first, each one a link to its invoice;
// its customer opens beside Customers, its job on its own page. The header's action starts a
// draft for a jobsite — its customer is the jobsite's — under an id minted here for that
// jobsite, so a start sent again is the same draft, and opens it.
import { OUTSTANDING } from "@trader/api/contract";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useEffect, useId, useState, type FormEvent } from "react";

import controls from "../../controls.module.css";
import { jobOption } from "../../format";
import { DataTable, type Column } from "../../data-table";
import { Failure, RefreshFailed, useBlocking } from "../../failure";
import { Field } from "../../field";
import { useSayNo } from "../../late-words";
import { answered, idFor } from "../../new-id";
import { Note } from "../../note";
import { PageHeader } from "../../page-header";
import { PanelFoot } from "../../panel-foot";
import { Presets } from "../../presets";
import { writeFailed } from "../../refusal";
import { SidePanel } from "../../side-panel";
import { useStrings } from "../../i18n";
import { StatusBadge } from "../../status-badge";
import { INVOICE_LOOK } from "../../status-look";
import { useTRPC } from "../../trpc";
import { useCompanyZone } from "../../use-company-zone";
import { useOnScreen } from "../../use-on-screen";
import { useAsked, useUrlFilters, writeFilters } from "../../use-url-filters";
import { keepList, takeSeen } from "../way-back";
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
  const queryClient = useQueryClient();
  const formId = useId();
  const [jobId, setJobId] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const onScreen = useOnScreen();
  const sayNo = useSayNo();
  const create = useMutation(
    trpc.invoice.create.mutationOptions({
      onSuccess: (answer, asked) => {
        answered("draft", asked.id);
        if (answer.result === "rejected")
          return sayNo(s.newDraft, t.requestFailed, setNote);
        // Left by then, it takes nobody to the draft: the list has it.
        if (onScreen()) onStarted(asked.id);
        else void queryClient.invalidateQueries(trpc.invoice.pathFilter());
      },
      onError: (error) => sayNo(s.newDraft, writeFailed(t, error), setNote),
    }),
  );
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setNote(null);
    create.mutate({ id: idFor("draft", jobId), jobId, currency: "USD" });
  };
  return (
    <form id={formId} onSubmit={submit} aria-label={s.newDraft}>
      <Field id="invoice-job" label={s.job}>
        <select
          id="invoice-job"
          aria-describedby="invoice-job-explain"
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
      <p id="invoice-job-explain" className={`secondary ${controls.caption}`}>
        {s.explain}
      </p>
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

export function InvoicesScreen() {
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
  const failed = useBlocking([list, jobs], [totals]);
  const unread = failed && <Failure error={failed.error} onRetry={failed.again} />;
  const items = list.data?.items ?? [];
  const add = () => asked.show();
  // An invoice's page leads back to the list as it stands, and the focus to its row.
  useEffect(
    () => keepList("/invoices", writeFilters(INVOICE_FILTERS, { show: preset })),
    [preset],
  );
  const drawn = list.data !== undefined && jobs.data !== undefined;
  useEffect(() => {
    if (drawn) takeSeen("/invoices");
  }, [drawn]);
  // A currency is never added to another: one amount for each, and a zero where there is
  // none, in the currency of whatever money there is.
  const totalled = totals.data;
  const money = (sums: readonly { currency: string; cents: number }[]) =>
    sums.length > 0
      ? sums.map((sum) => f.money(sum.cents, sum.currency))
      : f.money(
          0,
          [...(totalled?.outstanding ?? []), ...(totalled?.paidThisMonth ?? [])][0]
            ?.currency ??
            items[0]?.currency ??
            "USD",
        );
  // A figure's name stands from the first frame, over a bar until the figures are read, so
  // that its line is the same when they come.
  const figure = (label: string, sums?: Parameters<typeof money>[0]) =>
    sums === undefined
      ? { label, value: "", awaited: true }
      : { label, value: money(sums) };
  // After the status in the table; in a narrow row at the end of the due day's line.
  const unsent = (i: Row) =>
    notSent(i) && <StatusBadge {...INVOICE_LOOK.not_sent} label={s.notSent} />;
  const badge = (i: Row) => (
    <StatusBadge {...INVOICE_LOOK[i.status]} label={s.status[i.status]} />
  );
  const columns: Column<Row>[] = [
    {
      key: "number",
      header: s.number,
      cell: (i) => (
        <Link className={`${table.rowLink} ${table.whole}`} href={`/invoices/${i.id}`}>
          {i.number !== null ? (
            s.invoiceNo(i.number)
          ) : (
            // Known by its status alone, so a narrow row's name is its badge.
            <>
              <span className={table.forWide}>{s.status.draft}</span>
              <span className={table.forNarrow}>{badge(i)}</span>
            </>
          )}
        </Link>
      ),
    },
    {
      key: "customer",
      header: s.customer,
      // Over the job in one cell only the job is a link: two would stand in one row's height.
      cell: (i) => (
        <>
          <span className={table.forOne}>
            <Link href={`/customers?customer=${i.customer.id}`}>{i.customer.name}</Link>
          </span>
          <span className={table.forBoth}>{i.customer.name}</span>
        </>
      ),
      // A narrow row has room for one press, which opens the invoice: there the customer and
      // the job are words.
      narrow: { at: "line", cell: (i) => i.customer.name },
    },
    {
      key: "job",
      header: s.job,
      under: { column: "customer", named: t.both.customerJob },
      later: true,
      cell: (i) => <Link href={`/jobs/${i.job.id}`}>{i.job.name}</Link>,
      narrow: { at: "line", cell: (i) => i.job.name },
    },
    {
      key: "issued",
      header: s.issuedOn,
      wideOnly: true,
      later: true,
      narrow: { at: "none" },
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
      narrow: {
        cell: (i) =>
          i.dueOn !== null && (
            <span className={styles.dueLine}>
              <span>{s.dueOn(f.day(i.dueOn))}</span>
              {unsent(i)}
            </span>
          ),
      },
    },
    {
      key: "balance",
      header: s.balance,
      number: true,
      // A draft and a void invoice owe nothing: what a draft would come to is its total, and
      // is called so.
      cell: (i) =>
        i.state === "draft" ? (
          <span className={styles.comesTo}>
            <span className="secondary">{s.comesTo}</span>{" "}
            <span>{f.money(i.totalCents, i.currency)}</span>
          </span>
        ) : (
          <span className={i.owedCents > 0 ? "body-strong" : styles.nothing}>
            {f.money(i.owedCents, i.currency)}
          </span>
        ),
      // At a narrow row's end, with what it is under it; and nothing where nothing is owed.
      empty: (i) => i.state !== "draft" && i.owedCents === 0,
      narrow: {
        at: "right",
        cell: (i) => (
          <span className={i.state === "draft" ? styles.comesTo : undefined}>
            {f.money(i.state === "draft" ? i.totalCents : i.owedCents, i.currency)}
            <span className={`secondary ${styles.what}`}>
              {i.state === "draft" ? s.comesTo : s.owing}
            </span>
          </span>
        ),
      },
    },
    {
      key: "status",
      header: s.statusHeader,
      cell: (i) => (
        <span className={styles.marks}>
          {badge(i)}
          {unsent(i)}
        </span>
      ),
      empty: (i) => i.state === "draft",
      narrow: { at: "beside", cell: badge },
    },
  ];
  return (
    <>
      <PageHeader
        title={s.title}
        factsSmall
        // While the page did not load they are left out, and their room is kept.
        factPending={failed?.refused === false ? 3 : false}
        factFailed={failed !== undefined}
        facts={
          totalled === undefined && (failed !== undefined || !totals.isPending)
            ? undefined
            : [
                figure(s.owed, totalled?.outstanding),
                figure(s.figures.overdue, totalled?.overdue),
                figure(s.figures.paidThisMonth, totalled?.paidThisMonth),
              ]
        }
        // The filters share the action's row, from the first load on: the list comes in
        // under them.
        actions={
          <Presets
            choices={PRESETS.map((p) => ({
              key: p,
              label: s.presets[p],
              // Only of a whole list: of one cut short, a count would be wrong.
              ...(list.data?.truncated !== true && {
                count:
                  list.data === undefined
                    ? null
                    : items.filter((row) => shows(p, row)).length,
              }),
            }))}
            chosen={preset}
            onChoose={(p) => setFilters({ show: p })}
          />
        }
        action={{
          label: s.newDraft,
          opens: "invoice",
          held: failed !== undefined,
          onOpen: add,
        }}
      />
      <Note text={done} tone="saved" />
      <RefreshFailed reads={[list, jobs, totals]} />
      {asked.open && list.data !== undefined && jobs.data !== undefined && (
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
      {failed?.refused === true ? (
        unread
      ) : (
        <>
          {list.data?.truncated === true && (
            <Note text={s.truncated(list.data.items.length)} tone="info" />
          )}
          <DataTable
            caption={s.title}
            className={styles.list}
            columns={columns}
            loading={list.isPending || jobs.isPending}
            failed={unread}
            rows={items.filter((row) => shows(preset, row))}
            rowKey={(i) => i.id}
            empty={items.length === 0 ? s.none : s.noneHere}
            // None yet: the way on is New invoice, over the list. A filter that leaves none:
            // every invoice.
            emptyAction={
              items.length > 0 && (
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
          {drawn && <p className={`secondary ${styles.rule}`}>{s.explain}</p>}
        </>
      )}
    </>
  );
}
