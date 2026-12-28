"use client";

// The customers screen, on the shared table. The list is one query; every mutation
// invalidates it. The page header's action opens the create form in the side panel. A
// customer's name opens them there too, and which customer is in the address: the fields, their
// jobs with their states, and in the foot Save, which sends the changed fields and stops where
// another screen changed one too, and, last, the deactivation. How many jobs a customer has,
// in the list, opens them at those jobs. A `rejected` answer reads beside the buttons.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { type FormEvent, useEffect, useId, useRef, useState } from "react";

import controls from "../../controls.module.css";
import { DataTable, type Column } from "../../data-table";
import { Email } from "../../email";
import { Failure, RefreshFailed, useBlocking } from "../../failure";
import { Field } from "../../field";
import { hours, shownPhone, streetOf } from "../../format";
import { useStored } from "../../fact";
import { focusNext } from "../../in-use";
import { useSayNo } from "../../late-words";
import { LoadingRows } from "../../loading-rows";
import { answered, idFor } from "../../new-id";
import { Note } from "../../note";
import { DestructiveAction } from "../../row-editor";
import { SidePanel } from "../../side-panel";
import { StatusBadge } from "../../status-badge";
import { CUSTOMER_LOOK, JOB_LOOK } from "../../status-look";
import { JobsTitles } from "../../jobs-titles";
import { PageHeader } from "../../page-header";
import { PanelFoot } from "../../panel-foot";
import { useStrings } from "../../i18n";
import { pick } from "../../record-form";
import { writeFailed } from "../../refusal";
import table from "../../table.module.css";
import { useTRPC } from "../../trpc";
import { useRecordForm } from "../../use-record-form";
import { useAsked, usePanel } from "../../use-url-filters";
import { useOnScreen } from "../../use-on-screen";
import { useWide } from "../../use-wide";
import styles from "./customers.module.css";
import { WriteButton } from "../../write-button";

type Rows = NonNullable<ReturnType<typeof useCustomers>["data"]>;
type Row = Rows[number];
// A customer as a write answers them: without how many jobs they have.
type Stored = Omit<Row, "unarchivedJobs">;
const STATUS_ORDER = ["open", "complete", "archived"] as const;

// What the forms hold: every optional field as text, blank meaning none.
type Fields = {
  name: string;
  address: string;
  phone: string;
  email: string;
  notes: string;
};
const EMPTY: Fields = { name: "", address: "", phone: "", email: "", notes: "" };
const fieldsOf = (row: Stored): Fields => ({
  name: row.name,
  address: row.address ?? "",
  phone: row.phone ?? "",
  email: row.email ?? "",
  notes: row.notes ?? "",
});

function useCustomers() {
  const trpc = useTRPC();
  return useQuery(trpc.customer.list.queryOptions());
}

function useRefresh() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries(trpc.customer.pathFilter());
}

// The customer whose panel is open, in the address, and where it opens: at their `jobs`, or at
// its top.
const CUSTOMER_PANEL = { customer: "", at: "" };
// Another place of one customer's panel is no other panel: what is typed in it stands.
const CUSTOMER = ["customer"] as const;
const AT_JOBS = "customer-jobs";
// The focus on their heading, and the heading at the top of what the panel scrolls: the jobs are
// what was asked for, not the fields over them.
const toJobs = (heading: HTMLElement | null) => {
  heading?.focus({ preventScroll: true });
  heading?.scrollIntoView({ block: "start" });
};

export function CustomersScreen() {
  const { t } = useStrings();
  const list = useCustomers();
  // The Add form: its button's, and the command menu's New customer.
  const asked = useAsked("customer");
  // What the last add made, said under the title once its form has closed.
  const [added, setAdded] = useState<string | null>(null);
  const panel = usePanel(CUSTOMER_PANEL);
  const opened = list.data?.find((row) => row.id === panel.values.customer);
  const wide = useWide();
  const failed = useBlocking([list]);
  const unread = failed && <Failure error={failed.error} onRetry={failed.again} />;
  const add = () => {
    setAdded(null);
    asked.show();
  };
  return (
    <>
      <PageHeader
        titles={<JobsTitles on="customers" />}
        // On a page that is not theirs there is no button, and no room kept for one.
        action={
          failed?.refused === true
            ? undefined
            : {
                label: t.addCustomer,
                opens: "customer",
                held: failed !== undefined,
                onOpen: add,
              }
        }
      />
      <Note text={added} tone="saved" />
      <RefreshFailed reads={[list]} />
      {failed?.refused === true ? (
        unread
      ) : (
        <>
          {asked.open && failed === undefined && (
            <SidePanel
              title={t.addCustomer}
              sub={t.addCustomerPrinted}
              opensFrom="customer"
              keys={asked.keys}
              onClose={asked.close}
            >
              <CreateForm
                onDone={(name) => {
                  asked.close();
                  setAdded(t.customerAdded(name));
                }}
              />
            </SidePanel>
          )}
          <CustomersTable
            loading={list.isPending}
            failed={unread}
            rows={list.data ?? []}
            current={wide ? opened?.id : undefined}
            onOpen={(id) => panel.show({ customer: id })}
            onJobs={(id) => {
              panel.show({ customer: id, at: "jobs" });
              // Open at them already, only the focus goes there.
              if (id === opened?.id) toJobs(document.getElementById(AT_JOBS));
            }}
          />
          {opened !== undefined && (
            <CustomerPanel
              read={opened}
              atJobs={panel.values.at === "jobs"}
              onClose={panel.close}
            />
          )}
        </>
      )}
    </>
  );
}

// The five fields, shared by the create form and the editor; `id` keeps labels unique per row.
function CustomerFields({
  id,
  value,
  onChange,
  errors = {},
}: {
  id: string;
  value: Fields;
  onChange: (next: Fields) => void;
  // What is said under each field.
  errors?: Partial<Fields>;
}) {
  const { t } = useStrings();
  const field = (
    key: keyof Fields,
    label: string,
    props: React.InputHTMLAttributes<HTMLInputElement>,
    className = "",
  ) => (
    <Field id={`${id}-${key}`} label={label} className={className} error={errors[key]}>
      <input
        id={`${id}-${key}`}
        className={controls.input}
        autoComplete="off"
        value={value[key]}
        onChange={(e) => onChange({ ...value, [key]: e.target.value })}
        {...props}
      />
    </Field>
  );
  return (
    <div className={controls.fields}>
      {field(
        "name",
        t.name,
        { type: "text", required: true, maxLength: 200 },
        controls.across,
      )}
      {field("address", t.address, { type: "text", maxLength: 500 }, controls.across)}
      {field("phone", t.phone, { type: "tel", maxLength: 32 })}
      {field("email", t.email, { type: "email", maxLength: 254 })}
      <Field
        id={`${id}-notes`}
        label={t.notes}
        className={controls.across}
        error={errors.notes}
      >
        <textarea
          id={`${id}-notes`}
          className={`${controls.input} ${styles.notes}`}
          maxLength={2000}
          value={value.notes}
          onChange={(e) => onChange({ ...value, notes: e.target.value })}
        />
      </Field>
    </div>
  );
}

function CreateForm({ onDone }: { onDone: (name: string) => void }) {
  const { t } = useStrings();
  const trpc = useTRPC();
  const refresh = useRefresh();
  const formId = useId();
  const [value, setValue] = useState<Fields>(EMPTY);
  const [note, setNote] = useState<string | null>(null);
  const onScreen = useOnScreen();
  const sayNo = useSayNo();
  const create = useMutation(
    trpc.customer.create.mutationOptions({
      onSuccess: (answer, asked) => {
        answered("customer", asked.id);
        if (answer.result === "rejected")
          return sayNo(t.addCustomer, t.requestFailed, setNote);
        void refresh();
        // Made by a first try whose answer was lost, and deactivated since: nothing was added.
        if (answer.customer.deactivatedAt !== null)
          return sayNo(t.addCustomer, t.customerInactive, setNote);
        if (onScreen()) onDone(asked.name);
      },
      onError: (error) => sayNo(t.addCustomer, writeFailed(t, error), setNote),
    }),
  );
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setNote(null);
    create.mutate({ id: idFor("customer", value), ...value });
  };
  return (
    <form id={formId} aria-label={t.addCustomer} onSubmit={submit}>
      <CustomerFields id="new-customer" value={value} onChange={setValue} />
      <PanelFoot note={<Note text={note} />}>
        <WriteButton
          type="submit"
          form={formId}
          className={controls.primary}
          pending={create.isPending}
        >
          {t.addCustomer}
        </WriteButton>
      </PanelFoot>
    </form>
  );
}

function JobsCount({ n }: { n: number }) {
  const { t } = useStrings();
  return (
    <>
      <span className={table.forWide}>{n}</span>
      <span className={table.forNarrow}>{t.todayScreen.jobsCount(n)}</span>
    </>
  );
}

function CustomersTable({
  loading,
  failed,
  rows,
  current,
  onOpen,
  onJobs,
}: {
  loading: boolean;
  // What says that they could not be read.
  failed: React.ReactNode;
  rows: Rows;
  // The customer open beside the list.
  current: string | undefined;
  onOpen: (customerId: string) => void;
  onJobs: (customerId: string) => void;
}) {
  const { t } = useStrings();
  const columns: Column<Row>[] = [
    {
      key: "name",
      header: t.name,
      cell: (row) => row.name,
      open: (row) => ({ label: t.jobForm.open(row.name), onOpen: () => onOpen(row.id) }),
    },
    {
      key: "address",
      header: t.address,
      under: { column: "name", named: t.both.nameAddress },
      empty: (row) => row.address === null,
      // Its street: the whole address is in the customer's panel, and in a narrow row, which
      // has the line for it.
      cell: (row) => streetOf(row.address ?? ""),
      narrow: { cell: (row) => row.address },
    },
    {
      key: "phone",
      header: t.phone,
      empty: (row) => row.phone === null,
      // Written as People writes a number, "(401) 555-0120", whatever way it was typed.
      cell: (row) => (
        <span className={`${table.whole} ${styles.reach}`}>
          {shownPhone(row.phone ?? "")}
        </span>
      ),
    },
    {
      key: "email",
      header: t.email,
      under: { column: "phone", named: t.both.phoneEmail },
      empty: (row) => row.email === null,
      cell: (row) => (
        <span className={styles.reach}>
          <Email address={row.email ?? ""} />
        </span>
      ),
    },
    {
      key: "jobs",
      header: t.jobs,
      number: true,
      // A bare count under its column's name; "2 jobs" in a narrow row.
      cell: (row) =>
        row.unarchivedJobs === 0 ? (
          <JobsCount n={0} />
        ) : (
          <Link
            href={`/customers?customer=${row.id}&at=jobs`}
            aria-label={t.jobsOf(row.unarchivedJobs, row.name)}
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
              e.preventDefault();
              onJobs(row.id);
            }}
          >
            <JobsCount n={row.unarchivedJobs} />
          </Link>
        ),
    },
    {
      key: "status",
      header: t.status,
      cell: (row) =>
        row.deactivatedAt === null ? (
          <StatusBadge {...CUSTOMER_LOOK.active} label={t.customerActive} />
        ) : (
          <StatusBadge {...CUSTOMER_LOOK.deactivated} label={t.customerDeactivated} />
        ),
    },
  ];
  return (
    <DataTable
      caption={t.customers}
      columns={columns}
      loading={loading}
      failed={failed}
      rows={rows}
      rowKey={(row) => row.id}
      current={current}
      empty={t.emptyCustomers}
    />
  );
}

function CustomerPanel({
  read,
  atJobs,
  onClose,
}: {
  read: Row;
  atJobs: boolean;
  onClose: () => void;
}) {
  const { t } = useStrings();
  const [stored, setStored] = useStored<Stored>(read);
  return (
    <SidePanel
      title={read.name}
      sub={
        stored.deactivatedAt === null ? (
          t.addCustomerPrinted
        ) : (
          <>
            <StatusBadge {...CUSTOMER_LOOK.deactivated} label={t.customerDeactivated} />{" "}
            {t.addCustomerPrinted}
          </>
        )
      }
      onClose={onClose}
      keys={CUSTOMER}
      returnTo={read.id}
    >
      <Editor key={read.id} row={stored} onStored={setStored} />
      <CustomerJobs key={`${read.id}-jobs`} customerId={read.id} focused={atJobs} />
    </SidePanel>
  );
}

function Editor({ row, onStored }: { row: Stored; onStored: (stored: Stored) => void }) {
  const { t } = useStrings();
  const trpc = useTRPC();
  const refresh = useRefresh();
  const form = useRecordForm(row, fieldsOf);
  const [note, setNote] = useState<string | null>(null);
  const formId = useId();
  const sayNo = useSayNo();
  // What the server answers is shown at once, and the list is read again behind it.
  const save = useMutation(
    trpc.customer.update.mutationOptions({
      onSuccess: (answer) => {
        if (answer.result === "rejected")
          sayNo(row.name, t.changedElsewhere.late, () =>
            form.answer(answer.customer, answer.fields),
          );
        else {
          form.answer(answer.customer);
          setNote(t.saved);
        }
        void refresh();
      },
      onError: (error) => sayNo(row.name, writeFailed(t, error), setNote),
    }),
  );
  const turned = (answer: {
    result: string;
    customer?: Stored;
    unarchivedJobs?: number;
  }) => {
    if (answer.result === "rejected")
      sayNo(row.name, t.jobsUnarchived(answer.unarchivedJobs ?? 0), setNote);
    else setNote(answer.result === "unchanged" ? t.unchanged : t.saved);
    if (answer.customer !== undefined) onStored(answer.customer);
    void refresh();
    // Deactivate and Reactivate take each other's place: the focus follows to the one now
    // standing there.
    focusNext("[data-access] button");
  };
  const failed = (error: unknown) => sayNo(row.name, writeFailed(t, error), setNote);
  const deactivate = useMutation(
    trpc.customer.deactivate.mutationOptions({ onSuccess: turned, onError: failed }),
  );
  const reactivate = useMutation(
    trpc.customer.reactivate.mutationOptions({ onSuccess: turned, onError: failed }),
  );
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const changed = form.press(e.currentTarget as HTMLFormElement);
    // Nothing to save: nothing is asked.
    if (changed.length === 0) return setNote(t.unchanged);
    setNote(null);
    save.mutate({
      customerId: row.id,
      ...pick(form.typed, changed),
      seen: pick(form.opened, changed),
    });
  };
  return (
    <form id={formId} onSubmit={submit}>
      <CustomerFields
        id={`customer-${row.id}`}
        value={form.typed}
        onChange={form.type}
        errors={form.errors}
      />
      {/* The panel's one main button, as the add form's is. Each says of itself alone that it
          waits. */}
      <PanelFoot
        note={<Note text={note ?? form.stopped} />}
        end={
          <div data-access>
            {row.deactivatedAt === null ? (
              <DestructiveAction
                quiet
                label={t.deactivate}
                effect={t.deactivateCustomerEffect}
                disabled={deactivate.isPending}
                onConfirm={() => {
                  setNote(null);
                  deactivate.mutate({ customerId: row.id });
                }}
              />
            ) : (
              <WriteButton
                type="button"
                className={controls.quiet}
                pending={reactivate.isPending}
                onClick={() => {
                  setNote(null);
                  reactivate.mutate({ customerId: row.id });
                }}
              >
                {t.reactivate}
              </WriteButton>
            )}
          </div>
        }
      >
        <WriteButton
          type="submit"
          form={formId}
          className={controls.primary}
          pending={save.isPending}
        >
          {t.save}
        </WriteButton>
      </PanelFoot>
    </form>
  );
}

// Their jobs, each with its hours and its state and a link to its page: the open ones, then the
// complete ones, then those archived. `focused` where the panel was opened at them.
function CustomerJobs({ customerId, focused }: { customerId: string; focused: boolean }) {
  const { t } = useStrings();
  const trpc = useTRPC();
  const jobs = useQuery(trpc.job.list.queryOptions());
  const heading = useRef<HTMLHeadingElement>(null);
  // Two frames after the panel opens: beside its list it gives the focus to the row first
  // (side-panel.tsx).
  useEffect(() => {
    if (!focused) return;
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => toJobs(heading.current));
    });
    return () => cancelAnimationFrame(frame);
  }, [focused]);
  const theirs = STATUS_ORDER.flatMap((status) =>
    (jobs.data ?? []).filter((j) => j.customer.id === customerId && j.status === status),
  );
  return (
    <section
      className={styles.jobs}
      data-asked={focused || undefined}
      aria-labelledby={AT_JOBS}
    >
      <h3 id={AT_JOBS} ref={heading} tabIndex={-1} className="body-strong">
        {t.jobs}
      </h3>
      {jobs.data === undefined ? (
        jobs.isError ? (
          <Failure error={jobs.error} onRetry={() => void jobs.refetch()} />
        ) : (
          <LoadingRows />
        )
      ) : theirs.length === 0 ? (
        <p className="secondary">{t.noJobsYet}</p>
      ) : (
        <ul>
          {theirs.map((job) => (
            <li key={job.id}>
              <Link href={`/jobs/${job.id}`}>{job.name}</Link>
              <span className="secondary">
                {t.jobPage.toDate}: {t.hoursValue(hours(job.hours.toDate))}
              </span>
              <StatusBadge {...JOB_LOOK[job.status]} label={t.jobStatus[job.status]} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
