"use client";

// The customers screen, on the shared table. The list is one query; every mutation
// invalidates it. The page header's action opens the create form in the side panel. A
// customer's name opens them there too, and which customer is in the address: the fields, and
// in the foot Save, which sends the changed ones and stops where another screen changed one
// too, and, last, the deactivation. A `rejected` answer reads beside those buttons.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useId, useRef, useState } from "react";

import controls from "../../controls.module.css";
import { DataTable, type Column } from "../../data-table";
import { Email } from "../../email";
import { blocking, Failure, RefreshFailed } from "../../failure";
import { Field } from "../../field";
import { shownPhone, streetOf } from "../../format";
import { Note } from "../../note";
import { DestructiveAction } from "../../row-editor";
import { SidePanel } from "../../side-panel";
import { StatusBadge } from "../../status-badge";
import { CUSTOMER_LOOK } from "../../status-look";
import { JobsTabs } from "../../jobs-tabs";
import { PageHeader } from "../../page-header";
import { PanelFoot } from "../../panel-foot";
import { LoadingRows } from "../../loading-rows";
import { useStrings } from "../../i18n";
import { pick } from "../../record-form";
import table from "../../table.module.css";
import { useTRPC } from "../../trpc";
import { useRecordForm } from "../../use-record-form";
import { useAsked, usePanel } from "../../use-url-filters";
import { useWide } from "../../use-wide";
import styles from "./customers.module.css";
import { WriteButton } from "../../write-button";
import { uuidv7 } from "../../uuidv7";

type Rows = NonNullable<ReturnType<typeof useCustomers>["data"]>;
type Row = Rows[number];

// What the forms hold: every optional field as text, blank meaning none.
type Fields = {
  name: string;
  address: string;
  phone: string;
  email: string;
  notes: string;
};
const EMPTY: Fields = { name: "", address: "", phone: "", email: "", notes: "" };
const fieldsOf = (row: Row): Fields => ({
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

// The customer whose panel is open, in the address.
const CUSTOMER_PANEL = { customer: "" };

export function CustomersScreen({ signInHref }: { signInHref: string }) {
  const { t } = useStrings();
  const list = useCustomers();
  // The Add form: its button's, and the command menu's New customer.
  const asked = useAsked("customer");
  // What the last add made, said under the title once its form has closed.
  const [added, setAdded] = useState<string | null>(null);
  const panel = usePanel(CUSTOMER_PANEL);
  const opened = list.data?.find((row) => row.id === panel.values.customer);
  const wide = useWide();
  const ready = list.isSuccess;
  const add = () => {
    setAdded(null);
    asked.show();
  };
  return (
    <>
      <PageHeader
        above={<JobsTabs />}
        title={t.customers}
        action={{
          label: t.addCustomer,
          opens: "customer",
          held: !ready,
          onOpen: add,
        }}
      />
      <Note text={added} tone="saved" />
      <RefreshFailed reads={[list]} />
      {list.isPending ? (
        <LoadingRows names two />
      ) : blocking([list]) !== undefined || list.data === undefined ? (
        <Failure
          error={list.error}
          signInHref={signInHref}
          onRetry={() => void list.refetch()}
        />
      ) : (
        <>
          {asked.open && (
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
            rows={list.data}
            current={wide ? opened?.id : undefined}
            onOpen={(id) => panel.show({ customer: id })}
            // None yet: the way on is the first one.
            emptyAction={
              <button type="button" className={controls.secondary} onClick={add}>
                {t.firstCustomer}
              </button>
            }
          />
          {opened !== undefined && (
            <SidePanel
              title={opened.name}
              onClose={panel.close}
              keys={panel.keys}
              returnTo={opened.id}
            >
              <Editor key={opened.id} row={opened} />
            </SidePanel>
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
    <div className={styles.formGrid}>
      {field("name", t.name, {
        type: "text",
        required: true,
        maxLength: 200,
      })}
      {field("address", t.address, { type: "text", maxLength: 500 })}
      {field("phone", t.phone, { type: "tel", maxLength: 32 })}
      {field("email", t.email, { type: "email", maxLength: 254 })}
      <Field
        id={`${id}-notes`}
        label={t.notes}
        className={styles.wide}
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
  // The new customer's id: made for what the form holds and kept while it holds the same, so
  // a retry after a lost answer is the same customer; a conflict takes a new one.
  const minted = useRef<{ key: string; id: string } | null>(null);
  const create = useMutation(trpc.customer.create.mutationOptions());
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setNote(null);
    const key = JSON.stringify(value);
    if (minted.current?.key !== key) minted.current = { key, id: uuidv7() };
    create.mutate(
      { id: minted.current.id, ...value },
      {
        onSuccess: (answer, asked) => {
          // Answered: the next customer takes a new id, and so does a retry after a conflict.
          minted.current = null;
          if (answer.result === "rejected") return setNote(t.requestFailed);
          setValue(EMPTY);
          void refresh().then(() => onDone(asked.name));
        },
        onError: () => setNote(t.requestFailed),
      },
    );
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

function CustomersTable({
  rows,
  current,
  onOpen,
  emptyAction,
}: {
  rows: Rows;
  // The customer open beside the list.
  current: string | undefined;
  onOpen: (customerId: string) => void;
  emptyAction: React.ReactNode;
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
      // Its street: the whole address is in the customer's panel.
      cell: (row) => streetOf(row.address ?? ""),
    },
    {
      key: "phone",
      header: t.phone,
      empty: (row) => row.phone === null,
      // Written as People writes a number, "(401) 555-0120", whatever way it was typed.
      cell: (row) => <span className={table.whole}>{shownPhone(row.phone ?? "")}</span>,
    },
    {
      key: "email",
      header: t.email,
      under: { column: "phone", named: t.both.phoneEmail },
      empty: (row) => row.email === null,
      cell: (row) => <Email address={row.email ?? ""} />,
    },
    { key: "jobs", header: t.jobs, number: true, cell: (row) => row.unarchivedJobs },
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
      rows={rows}
      rowKey={(row) => row.id}
      current={current}
      empty={t.emptyCustomers}
      emptyAction={emptyAction}
    />
  );
}

function Editor({ row }: { row: Row }) {
  const { t } = useStrings();
  const trpc = useTRPC();
  const refresh = useRefresh();
  const form = useRecordForm(row, fieldsOf);
  const [note, setNote] = useState<string | null>(null);
  const formId = useId();
  const save = useMutation(
    trpc.customer.update.mutationOptions({
      onSuccess: async (answer) => {
        if (answer.result === "rejected") form.answer(answer.customer, answer.fields);
        else {
          form.answer(answer.customer);
          setNote(t.saved);
        }
        await refresh();
      },
      onError: () => setNote(t.requestFailed),
    }),
  );
  const answered = async (answer: { result: string; unarchivedJobs?: number }) => {
    setNote(
      answer.result === "rejected"
        ? t.jobsUnarchived(answer.unarchivedJobs ?? 0)
        : answer.result === "unchanged"
          ? t.unchanged
          : t.saved,
    );
    await refresh();
  };
  const failed = () => setNote(t.requestFailed);
  const deactivate = useMutation(
    trpc.customer.deactivate.mutationOptions({ onSuccess: answered, onError: failed }),
  );
  const reactivate = useMutation(
    trpc.customer.reactivate.mutationOptions({ onSuccess: answered, onError: failed }),
  );
  const busy = save.isPending || deactivate.isPending || reactivate.isPending;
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
      {/* The panel's one main button, as the add form's is. */}
      <PanelFoot
        note={<Note text={note ?? form.stopped} />}
        end={
          row.deactivatedAt === null ? (
            <DestructiveAction
              quiet
              label={t.deactivate}
              effect={t.deactivateCustomerEffect}
              disabled={busy}
              onConfirm={() => {
                setNote(null);
                deactivate.mutate({ customerId: row.id });
              }}
            />
          ) : (
            <WriteButton
              type="button"
              className={controls.textAction}
              pending={busy}
              onClick={() => {
                setNote(null);
                reactivate.mutate({ customerId: row.id });
              }}
            >
              {t.reactivate}
            </WriteButton>
          )
        }
      >
        <WriteButton
          type="submit"
          form={formId}
          className={controls.primary}
          pending={busy}
        >
          {t.save}
        </WriteButton>
      </PanelFoot>
    </form>
  );
}
