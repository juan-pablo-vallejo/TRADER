"use client";

// A job's side panel, the same from its row in Jobs and from its own page: whose it is and the
// way to its page under the name, its status, its details. Details and status are two
// procedures and two answers, and neither takes with it what is typed in the other. Details
// sends the facts that were changed, and stops where one of them was changed on another screen
// meanwhile, or from the phone at the jobsite (use-record-form.ts).
//
// A location left empty is found from the address by the server when the job is saved, and
// the save says what Google matched; the field takes a correction as coordinates or a maps
// address that carries them (location.ts), with a radius of 100 m at least.
import { pinUrl } from "@trader/api/contract";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { type FormEvent, type ReactNode, useId, useState } from "react";

import controls from "../../controls.module.css";
import { Fact, useStored } from "../../fact";
import { Failure } from "../../failure";
import { Field, focusFirstRefused } from "../../field";
import { useStrings } from "../../i18n";
import type { Catalog } from "../../i18n/en";
import { useSayNo } from "../../late-words";
import { LoadingRows } from "../../loading-rows";
import { Note } from "../../note";
import { PanelFoot, useCancels } from "../../panel-foot";
import { changedIn, pick } from "../../record-form";
import { writeFailed } from "../../refusal";
import { DestructiveAction } from "../../row-editor";
import { SidePanel } from "../../side-panel";
import { StatusBadge, ToneIcon } from "../../status-badge";
import { JOB_LOOK } from "../../status-look";
import { useTRPC } from "../../trpc";
import { useOnScreen } from "../../use-on-screen";
import { useRecordForm } from "../../use-record-form";
import { WriteButton } from "../../write-button";
import { Parts } from "../parts";
import { type Facts, factsOf, factsSaid, factsSeen } from "./facts";
import styles from "./jobs.module.css";
import { locationOf, type LocationProblem } from "./location";

export type Row = NonNullable<ReturnType<typeof useJobs>["data"]>[number];
export type Customers = NonNullable<ReturnType<typeof useCustomers>["data"]>;
type Job = Omit<Row, "hours">;
type Status = Row["status"];
export const STATUSES = [
  "open",
  "complete",
  "archived",
] as const satisfies readonly Status[];

// The customer select's own value for "add one here".
export const NEW_CUSTOMER = "new";

// `returnTo` beside the list, `opensFrom` on the job's own page (side-panel.tsx).
export function JobPanel({
  job,
  customers,
  said,
  startAt,
  returnTo,
  opensFrom,
  keys,
  onClose,
}: {
  job: Job;
  customers: ReturnType<typeof useCustomers>;
  // What the list has to say of the job, over everything else.
  said?: ReactNode;
  startAt?: "location";
  returnTo?: string;
  opensFrom?: string;
  keys: readonly string[];
  onClose: () => void;
}) {
  const { t } = useStrings();
  return (
    <SidePanel
      title={job.name}
      returnTo={returnTo}
      opensFrom={opensFrom}
      sub={
        <Parts
          of={[
            <Link key="customer" href={`/customers?customer=${job.customer.id}`}>
              {job.customer.name}
            </Link>,
            returnTo === undefined ? null : (
              <Link key="page" href={`/jobs/${job.id}`}>
                {t.jobForm.openPage}
              </Link>
            ),
          ]}
        />
      }
      keys={keys}
      onClose={onClose}
    >
      {/* On the page before its words, so they are said as they come. */}
      <div role="status">{said}</div>
      {customers.data !== undefined ? (
        <>
          <StatusFact key={`${job.id}-status`} job={job} />
          <FactsEditor
            key={job.id}
            row={job}
            customers={customers.data}
            startAt={startAt}
          />
        </>
      ) : customers.isError ? (
        <Failure
          title={t.jobForm.notLoaded}
          error={customers.error}
          onRetry={() => void customers.refetch()}
        />
      ) : (
        <LoadingRows />
      )}
    </SidePanel>
  );
}

// What a save says of its lookup (api jobs/write.ts): null when none was asked.
export type Lookup =
  | { outcome: "found"; address: string; exact: boolean; lat: number; lng: number }
  | { outcome: "not_found" }
  | { outcome: "no_answer" }
  | null;

// The address Google matched, "Approximate" when it is, and a link to see the pin on
// Google's own map (opened by the person: the office loads nothing of Google's); or that
// the address was not found, and the two ways to place it; or that Google did not answer,
// which is no fault of the address. In a status region that is on the page before its words.
export function LookupResult({ lookup }: { lookup: Lookup }) {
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
export const problemAt = (t: Catalog, problem: LocationProblem | null): Partial<Facts> =>
  problem === null
    ? {}
    : problem === "radius"
      ? { radiusM: t.jobForm.badRadius }
      : { location: t.jobForm.locationProblem[problem] };

export function useJobs() {
  const trpc = useTRPC();
  return useQuery(trpc.job.list.queryOptions());
}
export function useCustomers() {
  const trpc = useTRPC();
  return useQuery(trpc.customer.list.queryOptions());
}
function useRefresh() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries(trpc.job.pathFilter());
}

export function FactsFields<F extends Facts & { newCustomer?: string }>({
  id,
  customers,
  own,
  value,
  onChange,
  mayAddCustomer,
  unplaced = false,
  startAt,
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
  // The stored job has no location, and is one the clock asks for.
  unplaced?: boolean;
  // The field the panel was opened for.
  startAt?: "location";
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
    <>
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
      <div className={styles.place}>
        <div className={styles.locationGrid}>
          <Field id={`${id}-location`} label={t.jobForm.location} error={errors.location}>
            <input
              id={`${id}-location`}
              className={controls.input}
              type="text"
              autoComplete="off"
              data-autofocus={startAt === "location" ? "" : undefined}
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
        {unplaced && value.location.trim() === "" && (
          <StatusBadge plain tone="attention" label={t.jobPage.noLocationYet} />
        )}
        <p id={`${id}-location-hint`} className={`secondary ${controls.caption}`}>
          {t.jobForm.locationHint} {t.jobForm.locationFromCrew}
        </p>
      </div>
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
    </>
  );
}

// What a `rejected` answer says, by its code and the control it came from.
export const reason = (t: Catalog, code: string, on: "facts" | "status") =>
  code === "customer_inactive"
    ? on === "status"
      ? t.customerInactiveOnStatus
      : t.customerInactive
    : code === "has_invoices"
      ? t.hasInvoices
      : t.requestFailed;

function FactsEditor({
  row,
  customers,
  startAt,
}: {
  row: Job;
  customers: Customers;
  startAt: "location" | undefined;
}) {
  const { t } = useStrings();
  const trpc = useTRPC();
  const refresh = useRefresh();
  const form = useRecordForm<Job, Facts>(row, factsOf, factsSaid);
  const [note, setNote] = useState<string | null>(null);
  const [refused, setRefused] = useState<LocationProblem | null>(null);
  const [found, setFound] = useState<Lookup>(null);
  const formId = useId();
  const sayNo = useSayNo();
  const save = useMutation(
    trpc.job.update.mutationOptions({
      onSuccess: (answer) => {
        if (answer.result === "updated") {
          const saved = changedIn(factsOf(form.opened), factsOf(answer.job)).length > 0;
          // The form shows what was saved: a location Google found is now the field's.
          form.answer(answer.job);
          setNote(saved ? t.saved : t.unchanged);
          setFound(answer.lookup);
        } else if (answer.code === "stale")
          sayNo(row.name, t.changedElsewhere.late, () =>
            form.answer(answer.job, answer.fields),
          );
        else return sayNo(row.name, reason(t, answer.code, "facts"), setNote);
        void refresh();
      },
      onError: (error) => sayNo(row.name, writeFailed(t, error), setNote),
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
        unplaced={form.opened.location === null && row.status === "open"}
        startAt={startAt}
        errors={{ ...form.errors, ...problemAt(t, refused) }}
      />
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
function StatusFact({ job }: { job: Job }) {
  const { t } = useStrings();
  const [stored, setStored] = useStored<Pick<Job, "id" | "status">>(job);
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const sayNo = useSayNo();
  const show = (next: boolean) => {
    setNote(null);
    setOpen(next);
  };
  return (
    <div className={styles.status}>
      <Fact
        label={t.status}
        value={
          <StatusBadge {...JOB_LOOK[stored.status]} label={t.jobStatus[stored.status]} />
        }
        act={t.jobForm.changeStatus}
        open={open}
        onOpen={() => show(true)}
        note={note}
        tone={note === t.archivedNote ? "info" : undefined}
      >
        <StatusChoice
          job={stored}
          onStored={setStored}
          onCancel={() => show(false)}
          // A choice left before its answer is said here all the same, and one opened since
          // stays open.
          onDone={(text, stands) => {
            if (stands) setOpen(false);
            setNote(text);
          }}
          onRefused={(why) => sayNo(job.name, why, setNote)}
        />
      </Fact>
    </div>
  );
}

function StatusChoice({
  job,
  onStored,
  onDone,
  onRefused,
  onCancel,
}: {
  job: Pick<Job, "id" | "status">;
  onStored: (job: Pick<Job, "id" | "status">) => void;
  // What the change came to, and whether the choice still stood when the answer came.
  onDone: (text: string, stands: boolean) => void;
  // Why there was none, where the choice was left before the answer came.
  onRefused: (why: string) => void;
  onCancel: () => void;
}) {
  const { t } = useStrings();
  const trpc = useTRPC();
  const refresh = useRefresh();
  const [element, setElement] = useState<HTMLFormElement | null>(null);
  const form = useRecordForm<Pick<Job, "id" | "status">, { status: string }>(
    job,
    (r) => ({ status: r.status }),
    (r) => ({ status: t.jobStatus[r.status] }),
  );
  const { opened, typed } = form;
  const [note, setNote] = useState<string | null>(null);
  const stands = useOnScreen();
  useCancels(onCancel);
  const failed = (text: string) => (stands() ? setNote(text) : onRefused(text));
  const save = useMutation(
    trpc.job.setStatus.mutationOptions({
      onSuccess: (answer) => {
        if (answer.result !== "rejected") {
          onStored(answer.job);
          onDone(answer.job.status === "archived" ? t.archivedNote : t.saved, stands());
        } else if (answer.code === "stale") {
          if (stands()) form.answer(answer.job, ["status"]);
          else onRefused(t.changedElsewhere.late);
          onStored(answer.job);
        } else return failed(reason(t, answer.code, "status"));
        void refresh();
      },
      onError: (error) => failed(writeFailed(t, error)),
    }),
  );
  const send = () => {
    setNote(null);
    if (form.press(element).length === 0) return setNote(t.unchanged);
    save.mutate({
      jobId: job.id,
      status: typed.status as Status,
      seen: { status: opened.status },
    });
  };
  const statusId = `job-status-${job.id}`;
  return (
    <form
      ref={setElement}
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        send();
      }}
    >
      <Field id={statusId} label={t.status} error={form.errors.status}>
        <select
          id={statusId}
          className={controls.select}
          value={typed.status}
          onChange={(e) => {
            setNote(null);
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
            disabled={save.isPending}
            onConfirm={send}
          />
        ) : (
          <WriteButton
            type="submit"
            className={controls.secondary}
            pending={save.isPending}
          >
            {t.setStatus}
          </WriteButton>
        )}
        <button type="button" className={controls.textAction} onClick={onCancel}>
          {t.cancel}
        </button>
        <Note text={form.stopped ?? note} />
      </div>
    </form>
  );
}
