"use client";

// The Jobs screen: jobs belong to a customer. The hours on each come from `job.list`, the
// one labor derivation; nothing is added here. The status presets and the job open in the
// side panel are in the address. Details and status are two procedures and two answers.
// Details sends the facts that were changed, and stops where one of them was changed on
// another screen meanwhile, or from the phone at the jobsite (use-record-form.ts).
//
// A customer added in place on the create form is made first, then the job under it. A
// location left empty is found from the address by the server when the job is saved, and
// the save says what Google matched; the field takes a correction as coordinates or a maps
// address that carries them (location.ts), with a radius of 100 m at least.
import { JOBSITE_RADIUS_M, pinUrl } from "@trader/api/contract";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useId, useRef, useState } from "react";

import controls from "../../controls.module.css";
import { DataTable, type Column } from "../../data-table";
import { blocking, Failure, RefreshFailed } from "../../failure";
import { Field, focusFirstRefused } from "../../field";
import { hours, streetOf } from "../../format";
import { useStrings } from "../../i18n";
import type { Catalog } from "../../i18n/en";
import { JobsTabs } from "../../jobs-tabs";
import { Note } from "../../note";
import { PageHeader } from "../../page-header";
import { PanelFoot } from "../../panel-foot";
import { changedIn, pick } from "../../record-form";
import { DestructiveAction, EditorSection } from "../../row-editor";
import { SidePanel } from "../../side-panel";
import { StatusBadge, ToneIcon } from "../../status-badge";
import { JOB_LOOK } from "../../status-look";
import { useTRPC } from "../../trpc";
import { useRecordForm } from "../../use-record-form";
import { useAsked, usePanel, useUrlFilters } from "../../use-url-filters";
import { useWide } from "../../use-wide";
import { type Facts, factsOf, factsSaid, factsSeen } from "./facts";
import styles from "./jobs.module.css";
import { locationOf, type LocationProblem } from "./location";
import { WriteButton } from "../../write-button";
import table from "../../table.module.css";
import { uuidv7 } from "../../uuidv7";

type Rows = NonNullable<ReturnType<typeof useJobs>["data"]>;
type Row = Rows[number];
type Customers = NonNullable<ReturnType<typeof useCustomers>["data"]>;
type Status = Row["status"];
const STATUSES = ["open", "complete", "archived"] as const satisfies readonly Status[];

// The status shown, in the address, and the job whose panel is open.
// `from`: "page" when the panel was opened from the job's own page (job-screen.tsx).
const JOBS_FILTERS = { status: "open" };
const JOB_PANEL = { job: "", from: "" };

// The customer select's own value for "add one here".
const NEW_CUSTOMER = "new";

// The create form's facts, and the name of a customer added in place.
type NewFacts = Facts & { newCustomer: string };
const EMPTY: NewFacts = {
  customerId: "",
  newCustomer: "",
  name: "",
  address: "",
  notes: "",
  location: "",
  radiusM: String(JOBSITE_RADIUS_M),
};

// What a save says of its lookup (api jobs/write.ts): null when none was asked.
type Lookup =
  | { outcome: "found"; address: string; exact: boolean; lat: number; lng: number }
  | { outcome: "not_found" }
  | { outcome: "no_answer" }
  | null;

// The address Google matched, "Approximate" when it is, and a link to see the pin on
// Google's own map (opened by the person: the office loads nothing of Google's); or that
// the address was not found, and the two ways to place it; or that Google did not answer,
// which is no fault of the address. In a status region that is on the page before its words.
function LookupResult({ lookup }: { lookup: Lookup }) {
  const { t } = useStrings();
  return (
    <div role="status" className={styles.lookup}>
      {lookup?.outcome === "found" && (
        <>
          <p className="body">{t.jobForm.found(lookup.address)}</p>
          {!lookup.exact && (
            <p className={styles.approximate}>
              <StatusBadge tone="attention" label={t.jobForm.approximate} />
              <span className="secondary">{t.jobForm.approximateHint}</span>
            </p>
          )}
          <p>
            <a
              className={controls.linkTarget}
              href={pinUrl(lookup.lat, lookup.lng)}
              target="_blank"
              rel="noreferrer"
            >
              {t.jobForm.checkPin}
            </a>
          </p>
        </>
      )}
      {(lookup?.outcome === "not_found" || lookup?.outcome === "no_answer") && (
        <p className={`secondary ${controls.note}`}>
          <ToneIcon tone="attention" />
          {lookup.outcome === "not_found" ? t.jobForm.notFound : t.jobForm.noAnswer}
        </p>
      )}
    </div>
  );
}

// What is wrong with the location or its radius, under that field.
const problemAt = (t: Catalog, problem: LocationProblem | null): Partial<Facts> =>
  problem === null
    ? {}
    : problem === "radius"
      ? { radiusM: t.jobForm.badRadius }
      : { location: t.jobForm.locationProblem[problem] };

function useJobs() {
  const trpc = useTRPC();
  return useQuery(trpc.job.list.queryOptions());
}
function useCustomers() {
  const trpc = useTRPC();
  return useQuery(trpc.customer.list.queryOptions());
}
function useRefresh() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries(trpc.job.pathFilter());
}

export function JobsScreen({ signInHref }: { signInHref: string }) {
  const { t } = useStrings();
  const list = useJobs();
  const customers = useCustomers();
  const [filters, setFilters] = useUrlFilters(JOBS_FILTERS);
  const panel = usePanel(JOB_PANEL);
  const router = useRouter();
  // The Add form: its button's, and the command menu's New job.
  const asked = useAsked("job");
  const [note, setNote] = useState<string | null>(null);
  // What the last added job's lookup found, said under the note.
  const [added, setAdded] = useState<Lookup>(null);
  const failed = blocking([list, customers]);
  const add = () => {
    setNote(null);
    setAdded(null);
    asked.show();
  };
  const shown: Status | "all" =
    filters.status === "all" || (STATUSES as readonly string[]).includes(filters.status)
      ? (filters.status as Status | "all")
      : "open";
  const opened = list.data?.find((row) => row.id === panel.values.job);
  const wide = useWide();
  // The open job as it was opened. Its row is in the list whatever the preset says, for one
  // opened by its address too, until its status is changed under a preset that leaves it out.
  const [was, setWas] = useState<{ id: string; status: Status } | null>(null);
  if (opened === undefined ? was !== null : was?.id !== opened.id)
    setWas(opened === undefined ? null : { id: opened.id, status: opened.status });
  const changed = was !== null && opened !== undefined && opened.status !== was.status;
  const left = changed && was.status === shown;
  const rows = (list.data ?? []).filter(
    (j) =>
      shown === "all" || j.status === shown || (j.id === panel.values.job && !changed),
  );
  return (
    <>
      <PageHeader
        above={<JobsTabs />}
        title={t.jobs}
        // The filters share the action's row, from the first load on: the table comes in
        // under them.
        actions={
          <div className={controls.presets} role="group" aria-label={t.show}>
            {[...STATUSES, "all" as const].map((s) => (
              <button
                key={s}
                type="button"
                className={controls.secondary}
                data-word={s === "all" ? t.allJobs : t.jobStatus[s]}
                aria-pressed={shown === s}
                onClick={() => setFilters({ status: s })}
              >
                {s === "all" ? t.allJobs : t.jobStatus[s]}
              </button>
            ))}
          </div>
        }
        action={{
          label: t.addJob,
          opens: "job",
          held: failed !== undefined,
          onOpen: add,
        }}
      />
      <RefreshFailed reads={[list, customers]} />
      {asked.open && customers.data !== undefined && list.data !== undefined && (
        <SidePanel
          title={t.addJob}
          opensFrom="job"
          keys={asked.keys}
          onClose={asked.close}
        >
          <CreateForm
            customers={customers.data}
            onDone={(name, lookup) => {
              asked.close();
              // A new job is open: under a filter that hides open jobs the list changes to
              // the one that shows it, so what was just added is on screen.
              if (shown !== "open" && shown !== "all") setFilters({ status: "open" });
              setNote(t.jobForm.added(name));
              setAdded(lookup);
            }}
          />
        </SidePanel>
      )}
      <Note text={note} tone="saved" />
      <LookupResult lookup={added} />
      {failed !== undefined ? (
        <Failure
          error={failed.error}
          signInHref={signInHref}
          onRetry={() => void failed.refetch()}
        />
      ) : (
        <>
          <JobsTable
            loading={list.isPending || customers.isPending}
            rows={rows}
            every={shown === "all"}
            current={wide ? opened?.id : undefined}
            onOpen={(id) => panel.show({ job: id })}
            // Nothing at all yet: the way on is the first job. A filter that leaves
            // nothing: the way out is every job.
            empty={(list.data ?? []).length === 0 ? t.noJobsYet : t.emptyJobs}
            emptyAction={
              (list.data ?? []).length === 0 ? (
                <button type="button" className={controls.secondary} onClick={add}>
                  {t.firstJob}
                </button>
              ) : (
                <button
                  type="button"
                  className={controls.secondary}
                  onClick={() => setFilters({ status: "all" })}
                >
                  {t.showAll}
                </button>
              )
            }
          />
          {opened !== undefined && customers.data !== undefined && (
            <SidePanel
              title={opened.name}
              returnTo={opened.id}
              keys={panel.keys}
              // Opened from the job's own page, it goes back there: the person is where
              // they were. Opened from this list, it closes onto the list.
              onClose={() =>
                panel.values.from === "page"
                  ? router.push(`/jobs/${opened.id}`)
                  : panel.close()
              }
            >
              {/* On the page before its words, so they are said as they come. */}
              <div role="status">
                {left && (
                  <p className={`body ${styles.left}`}>
                    <ToneIcon tone="done" />
                    <span>
                      <strong className="body-strong">
                        {`${t.jobStatus[opened.status]}.`}
                      </strong>{" "}
                      {t.jobForm.leftList.gone(t.jobStatus[was.status])}{" "}
                      <button type="button" onClick={() => setFilters({ status: "all" })}>
                        {t.jobForm.leftList.show}
                      </button>
                    </span>
                  </p>
                )}
              </div>
              <EditorSection heading={t.details}>
                <FactsEditor key={opened.id} row={opened} customers={customers.data} />
              </EditorSection>
              <StatusEditor key={`${opened.id}-status`} row={opened} />
            </SidePanel>
          )}
        </>
      )}
    </>
  );
}

function JobsTable({
  loading,
  rows,
  every,
  current,
  onOpen,
  empty,
  emptyAction,
}: {
  loading: boolean;
  rows: Rows;
  // Jobs of every status: only then does the status say more than the filter chosen above.
  every: boolean;
  // The job open beside the list.
  current: string | undefined;
  onOpen: (jobId: string) => void;
  empty: string;
  emptyAction: React.ReactNode;
}) {
  const { t } = useStrings();
  const columns: Column<Row>[] = [
    {
      key: "job",
      header: t.job,
      // A job's name, anywhere in the office, goes to its own page. With a job open beside
      // the list, which covers Edit, a plain press on another's opens that one in its place.
      cell: (row) => (
        <Link
          className={table.rowLink}
          href={`/jobs/${row.id}`}
          aria-label={t.jobPage.openJob(row.name)}
          onClick={(e) => {
            if (current === undefined || current === row.id) return;
            if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
            e.preventDefault();
            onOpen(row.id);
          }}
        >
          {row.name}
        </Link>
      ),
    },
    {
      key: "customer",
      header: t.customer,
      cell: (row) => row.customer.name,
    },
    {
      key: "status",
      header: t.status,
      wideOnly: !every,
      cell: (row) => (
        <StatusBadge {...JOB_LOOK[row.status]} label={t.jobStatus[row.status]} />
      ),
    },
    {
      key: "week",
      header: t.jobForm.hoursWeek,
      number: true,
      cell: (row) => hours(row.hours.week),
    },
    {
      key: "toDate",
      header: t.jobForm.hoursToDate,
      number: true,
      cell: (row) => hours(row.hours.toDate),
    },
    {
      key: "address",
      header: t.address,
      under: { column: "job", named: t.both.jobAddress },
      empty: (row) => row.address === null && row.location !== null,
      // Its street: the whole address is in the job's panel and on its page. A job with no
      // location is marked: the clock cannot find it.
      cell: (row) => (
        <span className={styles.address}>
          {row.address !== null && <span>{streetOf(row.address)}</span>}
          {row.location === null && <StatusBadge tone="attention" label={t.noLocation} />}
        </span>
      ),
    },
    {
      key: "edit",
      header: t.jobPage.edit,
      hiddenHeader: true,
      cell: () => t.jobForm.editShort,
      // Named "Edit, <job>": the word it shows, then whose.
      open: (row) => ({ label: row.name, onOpen: () => onOpen(row.id) }),
      action: true,
    },
  ];
  return (
    <DataTable
      className={styles.jobs}
      caption={t.jobs}
      columns={columns}
      loading={loading}
      rows={rows}
      rowKey={(row) => row.id}
      current={current}
      empty={empty}
      emptyAction={emptyAction}
    />
  );
}

function FactsFields<F extends Facts & { newCustomer?: string }>({
  id,
  customers,
  own,
  value,
  onChange,
  mayAddCustomer,
  errors,
}: {
  id: string;
  customers: Customers;
  // The customer a stored job is under.
  own?: { id: string; name: string };
  value: F;
  onChange: (next: F) => void;
  // What is said under each field.
  errors: Partial<Facts>;
  // The create form adds a customer in place; a job's editor only moves it between them.
  mayAddCustomer: boolean;
}) {
  const { t } = useStrings();
  const set =
    (key: keyof Facts | "newCustomer") =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
      onChange({ ...value, [key]: e.target.value });
  // Active customers, plus the job's own, so the select shows the truth: one deactivated, or
  // one added on another screen since the customers were read.
  const options: { id: string; name: string }[] = customers.filter(
    (c) => c.deactivatedAt === null || c.id === value.customerId,
  );
  if (own !== undefined && !options.some((c) => c.id === own.id)) options.push(own);
  return (
    <div className={styles.formGrid}>
      <Field id={`${id}-customerId`} label={t.customer} error={errors.customerId}>
        <select
          id={`${id}-customerId`}
          data-autofocus={mayAddCustomer ? "" : undefined}
          className={controls.select}
          required
          value={value.customerId}
          onChange={set("customerId")}
        >
          <option value="">{t.chooseCustomer}</option>
          {mayAddCustomer && (
            <option value={NEW_CUSTOMER}>{t.jobForm.newCustomer}</option>
          )}
          {options.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </Field>
      {value.customerId === NEW_CUSTOMER && (
        <Field id={`${id}-newCustomer`} label={t.jobForm.newCustomerName}>
          <input
            id={`${id}-newCustomer`}
            className={controls.input}
            type="text"
            required
            maxLength={200}
            autoComplete="off"
            value={value.newCustomer ?? ""}
            onChange={set("newCustomer")}
          />
        </Field>
      )}
      <Field id={`${id}-name`} label={t.job} error={errors.name}>
        <input
          id={`${id}-name`}
          className={controls.input}
          type="text"
          required
          maxLength={200}
          autoComplete="off"
          value={value.name}
          onChange={set("name")}
        />
      </Field>
      <div className={styles.wide}>
        <Field id={`${id}-address`} label={t.address} error={errors.address}>
          <input
            id={`${id}-address`}
            className={controls.input}
            type="text"
            maxLength={500}
            autoComplete="off"
            value={value.address}
            onChange={set("address")}
          />
        </Field>
      </div>
      <div className={styles.wide}>
        <Field
          id={`${id}-notes`}
          label={t.jobForm.notes}
          error={errors.notes}
          hint={t.jobForm.notesHint}
        >
          <textarea
            id={`${id}-notes`}
            className={controls.input}
            rows={3}
            maxLength={2000}
            value={value.notes}
            onChange={set("notes")}
          />
        </Field>
      </div>
      <div className={styles.wide}>
        <div className={styles.locationGrid}>
          <Field id={`${id}-location`} label={t.jobForm.location} error={errors.location}>
            <input
              id={`${id}-location`}
              className={controls.input}
              type="text"
              autoComplete="off"
              aria-describedby={`${id}-location-hint`}
              value={value.location}
              onChange={set("location")}
            />
          </Field>
          <Field
            id={`${id}-radiusM`}
            label={t.radiusM}
            className={styles.radius}
            error={errors.radiusM}
          >
            <input
              id={`${id}-radiusM`}
              className={controls.input}
              type="text"
              inputMode="numeric"
              maxLength={6}
              autoComplete="off"
              value={value.radiusM}
              onChange={set("radiusM")}
            />
          </Field>
        </div>
        <p id={`${id}-location-hint`} className={`secondary ${controls.caption}`}>
          {t.jobForm.locationHint} {t.jobForm.locationFromCrew}
        </p>
      </div>
    </div>
  );
}

// What a `rejected` answer says, by its code and the control it came from.
const reason = (t: Catalog, code: string, on: "facts" | "status") =>
  code === "customer_inactive"
    ? on === "status"
      ? t.customerInactiveOnStatus
      : t.customerInactive
    : code === "has_invoices"
      ? t.hasInvoices
      : t.requestFailed;

function CreateForm({
  customers,
  onDone,
}: {
  customers: Customers;
  onDone: (name: string, lookup: Lookup) => void;
}) {
  const { t } = useStrings();
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const [facts, setFacts] = useState<NewFacts>(EMPTY);
  const [note, setNote] = useState<string | null>(null);
  const [refused, setRefused] = useState<LocationProblem | null>(null);
  const formId = useId();
  // A customer made by a first press and kept: if the job is then refused, a second press
  // does not make the customer twice.
  const [made, setMade] = useState<{ name: string; id: string } | null>(null);
  // Each new record's id: made for what the form holds and kept while it holds the same, so a
  // retry after a lost answer is the same record; a conflict takes a new one.
  const minted = useRef<Record<"customer" | "job", { key: string; id: string } | null>>({
    customer: null,
    job: null,
  });
  const idFor = (which: "customer" | "job", contents: unknown) => {
    const key = JSON.stringify(contents);
    const held = minted.current[which];
    if (held?.key === key) return held.id;
    const id = uuidv7();
    minted.current[which] = { key, id };
    return id;
  };
  const addCustomer = useMutation(trpc.customer.create.mutationOptions());
  const create = useMutation(trpc.job.create.mutationOptions());
  const busy = addCustomer.isPending || create.isPending;
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const form = e.currentTarget as HTMLFormElement;
    const located = locationOf(facts);
    setRefused(located.ok ? null : located.problem);
    // Every refused field on one press: the browser's own beside the location's.
    if (!form.checkValidity() || !located.ok) return focusFirstRefused(form);
    setNote(null);
    try {
      let customerId = facts.customerId;
      if (customerId === NEW_CUSTOMER) {
        const name = facts.newCustomer.trim();
        if (made !== null && made.name === name) customerId = made.id;
        else {
          const contact = { name, address: null, phone: null, email: null, notes: null };
          const answer = await addCustomer.mutateAsync({
            id: idFor("customer", contact),
            ...contact,
          });
          if (answer.result === "rejected") {
            minted.current.customer = null;
            return setNote(t.requestFailed);
          }
          customerId = answer.customer.id;
          setMade({ name, id: customerId });
          await queryClient.invalidateQueries(trpc.customer.pathFilter());
        }
      }
      const sent = {
        customerId,
        name: facts.name,
        address: facts.address,
        notes: facts.notes,
        location: located.location,
        radiusM: located.radiusM,
      };
      const answer = await create.mutateAsync({ id: idFor("job", sent), ...sent });
      if (answer.result === "rejected") {
        if (answer.code === "id_conflict") minted.current.job = null;
        return setNote(reason(t, answer.code, "facts"));
      }
      minted.current.job = null;
      await queryClient.invalidateQueries(trpc.job.pathFilter());
      setFacts(EMPTY);
      onDone(answer.job.name, answer.result === "created" ? answer.lookup : null);
    } catch {
      setNote(t.requestFailed);
    }
  };
  return (
    <form id={formId} aria-label={t.addJob} noValidate onSubmit={(e) => void submit(e)}>
      <FactsFields
        id="new-job"
        customers={customers}
        value={facts}
        onChange={(next) => {
          setRefused(null);
          setFacts(next);
        }}
        mayAddCustomer
        errors={problemAt(t, refused)}
      />
      <PanelFoot note={<Note text={note} />}>
        <WriteButton
          type="submit"
          form={formId}
          className={controls.primary}
          pending={busy}
        >
          {t.addJob}
        </WriteButton>
      </PanelFoot>
    </form>
  );
}

function FactsEditor({ row, customers }: { row: Row; customers: Customers }) {
  const { t } = useStrings();
  const trpc = useTRPC();
  const refresh = useRefresh();
  const form = useRecordForm<Omit<Row, "hours">, Facts>(row, factsOf, factsSaid);
  const [note, setNote] = useState<string | null>(null);
  const [refused, setRefused] = useState<LocationProblem | null>(null);
  const [found, setFound] = useState<Lookup>(null);
  const formId = useId();
  const save = useMutation(
    trpc.job.update.mutationOptions({
      onSuccess: async (answer) => {
        if (answer.result === "updated") {
          const saved = changedIn(factsOf(form.opened), factsOf(answer.job)).length > 0;
          // The form shows what was saved: a location Google found is now the field's.
          form.answer(answer.job);
          setNote(saved ? t.saved : t.unchanged);
          setFound(answer.lookup);
        } else if (answer.code === "stale") form.answer(answer.job, answer.fields);
        else return setNote(reason(t, answer.code, "facts"));
        await refresh();
      },
      onError: () => setNote(t.requestFailed),
    }),
  );
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const element = e.currentTarget as HTMLFormElement;
    setNote(null);
    setFound(null);
    const located = locationOf(form.typed);
    setRefused(located.ok ? null : located.problem);
    if (!element.checkValidity() || !located.ok) return focusFirstRefused(element);
    const changed = form.press(element);
    // Nothing to save: nothing is sent, unless the job has an address and no location, which
    // the server looks up again on any save.
    const { opened } = form;
    const unplaced = opened.address !== null && opened.location === null;
    if (changed.length === 0 && !unplaced) return setNote(t.unchanged);
    const { location, radiusM } = located;
    save.mutate({
      jobId: row.id,
      // Each fact by itself, the place's pair and its circle apart: a new address says
      // nothing of the place, and the server looks it up again where that is due.
      ...pick(
        {
          ...form.typed,
          location: location && { lat: location.lat, lng: location.lng },
          radiusM,
        },
        changed,
      ),
      seen: pick(factsSeen(opened), changed),
    });
  };
  return (
    <form id={formId} noValidate onSubmit={submit}>
      <FactsFields
        id={`job-${row.id}`}
        customers={customers}
        own={form.opened.customer}
        value={form.typed}
        onChange={(next) => {
          setRefused(null);
          form.type(next);
        }}
        mayAddCustomer={false}
        errors={{ ...form.errors, ...problemAt(t, refused) }}
      />
      {/* The panel's one main button, as the add form's is. The status under this form is
          set by itself, beside its own button. */}
      <PanelFoot note={<Note text={form.stopped ?? note} />}>
        <WriteButton
          type="submit"
          form={formId}
          className={controls.primary}
          pending={save.isPending}
        >
          {t.saveDetails}
        </WriteButton>
      </PanelFoot>
      <LookupResult lookup={found} />
    </form>
  );
}

// The status, by itself: what is sent is a change, never what the panel happened to show, and
// it stops where another screen set the status meanwhile.
function StatusEditor({ row }: { row: Row }) {
  const { t } = useStrings();
  const trpc = useTRPC();
  const refresh = useRefresh();
  const section = useRef<HTMLElement>(null);
  const form = useRecordForm<Pick<Row, "status">, { status: string }>(
    row,
    (r) => ({ status: r.status }),
    (r) => ({ status: t.jobStatus[r.status] }),
  );
  const { opened, typed } = form;
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const setStatusCall = useMutation(
    trpc.job.setStatus.mutationOptions({
      onSuccess: async (answer) => {
        if (answer.result !== "rejected") {
          form.answer(answer.job);
          setStatusNote(answer.job.status === "archived" ? t.archivedNote : t.saved);
        } else if (answer.code === "stale") form.answer(answer.job, ["status"]);
        else setStatusNote(reason(t, answer.code, "status"));
        await refresh();
      },
      onError: () => setStatusNote(t.requestFailed),
    }),
  );
  const send = () => {
    setStatusNote(null);
    if (form.press(section.current).length === 0) return setStatusNote(t.unchanged);
    setStatusCall.mutate({
      jobId: row.id,
      status: typed.status as Status,
      seen: { status: opened.status },
    });
  };
  const statusId = `job-status-${row.id}`;
  return (
    <EditorSection ref={section}>
      <Field id={statusId} label={t.status} error={form.errors.status}>
        <select
          id={statusId}
          className={controls.select}
          value={typed.status}
          onChange={(e) => {
            setStatusNote(null);
            form.type({ status: e.target.value });
          }}
        >
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {t.jobStatus[s]}
            </option>
          ))}
        </select>
      </Field>
      <div className={controls.act}>
        {typed.status === "archived" && opened.status !== "archived" ? (
          // Archiving takes the job off every phone: asked first, as deactivating a
          // customer is.
          <DestructiveAction
            plain
            label={t.setStatus}
            effect={t.archiveJobEffect}
            disabled={setStatusCall.isPending}
            onConfirm={send}
          />
        ) : (
          <WriteButton
            type="button"
            className={controls.secondary}
            pending={setStatusCall.isPending}
            onClick={send}
          >
            {t.setStatus}
          </WriteButton>
        )}
        <Note
          text={form.stopped ?? statusNote}
          tone={statusNote === t.archivedNote ? "info" : undefined}
        />
      </div>
    </EditorSection>
  );
}
