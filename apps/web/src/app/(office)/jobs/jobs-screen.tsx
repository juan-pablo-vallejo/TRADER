"use client";

// The Jobs screen: jobs belong to a customer. The hours on each come from `job.list`, the
// one labor derivation; nothing is added here. The status presets and the job open in the
// side panel (job-editor.tsx) are in the address. A customer added in place on the create
// form is made first, then the job under it.
import { JOBSITE_RADIUS_M } from "@trader/api/contract";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { type FormEvent, useEffect, useId, useState } from "react";

import controls from "../../controls.module.css";
import { DataTable, type Column } from "../../data-table";
import { Failure, RefreshFailed, useBlocking } from "../../failure";
import { focusFirstRefused } from "../../field";
import { hours, streetOf } from "../../format";
import { useStrings } from "../../i18n";
import { JobsTitles } from "../../jobs-titles";
import { useSayNo } from "../../late-words";
import { answered, idFor } from "../../new-id";
import { Note } from "../../note";
import { PageHeader } from "../../page-header";
import { PanelFoot } from "../../panel-foot";
import { Presets } from "../../presets";
import { writeFailed } from "../../refusal";
import { SidePanel } from "../../side-panel";
import { StatusBadge, ToneIcon } from "../../status-badge";
import { JOB_LOOK } from "../../status-look";
import { leavesFocus } from "../../toast";
import { useTRPC } from "../../trpc";
import { useOnScreen } from "../../use-on-screen";
import { useAsked, usePanel, useUrlFilters } from "../../use-url-filters";
import { useWide } from "../../use-wide";
import { writeFilters } from "../../url-filters";
import type { Facts } from "./facts";
import { HoursLine } from "./hours-line";
import {
  type Customers,
  FactsFields,
  JobPanel,
  type Lookup,
  LookupResult,
  NEW_CUSTOMER,
  problemAt,
  reason,
  type Row,
  STATUSES,
  useCustomers,
  useJobs,
} from "./job-editor";
import styles from "./jobs.module.css";
import { locationOf, type LocationProblem } from "./location";
import { WriteButton } from "../../write-button";
import table from "../../table.module.css";
import { keepList, takeSeen } from "../way-back";

const PRESETS = [...STATUSES, "all"] as const;
type Preset = (typeof PRESETS)[number];
const shows = (preset: Preset, job: Row): boolean =>
  preset === "all" || job.status === preset;

// The status shown, in the address, and the job whose panel is open.
const JOBS_FILTERS = { status: "open" };
const JOB_PANEL = { job: "" };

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

export function JobsScreen() {
  const { t } = useStrings();
  const list = useJobs();
  const customers = useCustomers();
  const [filters, setFilters] = useUrlFilters(JOBS_FILTERS);
  const panel = usePanel(JOB_PANEL);
  // The Add form: its button's, and the command menu's New job.
  const asked = useAsked("job");
  const [note, setNote] = useState<string | null>(null);
  // What the last added job's lookup found, said under the note.
  const [added, setAdded] = useState<Lookup>(null);
  const failed = useBlocking([list, customers]);
  const unread = failed && <Failure error={failed.error} onRetry={failed.again} />;
  const add = () => {
    setNote(null);
    setAdded(null);
    asked.show();
  };
  const shown: Preset = (PRESETS as readonly string[]).includes(filters.status)
    ? (filters.status as Preset)
    : "open";
  const opened = list.data?.find((row) => row.id === panel.values.job);
  const wide = useWide();
  // The open job as it was opened. Its row is in the list whatever the preset says, for one
  // opened by its address too, until its status is changed under a preset that leaves it out.
  const [was, setWas] = useState<{ id: string; status: Row["status"] } | null>(null);
  if (opened === undefined ? was !== null : was?.id !== opened.id)
    setWas(opened === undefined ? null : { id: opened.id, status: opened.status });
  const changed = was !== null && opened !== undefined && opened.status !== was.status;
  const left = changed && was.status === shown;
  const rows = (list.data ?? []).filter(
    (j) => shows(shown, j) || (j.id === panel.values.job && !changed),
  );
  // A job's page leads back to the list as it stands, and the focus to the job's row.
  useEffect(
    () => keepList("/jobs", writeFilters(JOBS_FILTERS, { status: shown })),
    [shown],
  );
  const drawn = list.data !== undefined;
  useEffect(() => {
    if (drawn) takeSeen("/jobs");
  }, [drawn]);
  return (
    <>
      <PageHeader
        titles={<JobsTitles on="jobs" />}
        // The filters share the action's row, from the first load on: the table comes in
        // under them.
        actions={
          <Presets
            choices={PRESETS.map((s) => ({
              key: s,
              label: s === "all" ? t.allJobs : t.jobStatus[s],
              count: list.data?.filter((j) => shows(s, j)).length ?? null,
            }))}
            chosen={shown}
            onChoose={(s) => setFilters({ status: s })}
          />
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
            onDone={(name, lookup, stands) => {
              if (stands) asked.close();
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
      {failed?.refused === true ? (
        unread
      ) : (
        <>
          <JobsTable
            loading={list.isPending || customers.isPending}
            failed={unread}
            rows={rows}
            shown={shown}
            current={wide ? opened?.id : undefined}
            onOpen={(id) => panel.show({ job: id })}
            // Nothing at all yet: the way on is Add job, over the list. A filter that leaves
            // nothing: the way out is every job.
            empty={(list.data ?? []).length === 0 ? t.noJobsYet : t.emptyJobs}
            emptyAction={
              (list.data ?? []).length > 0 && (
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
            <JobPanel
              job={opened}
              customers={customers}
              returnTo={opened.id}
              keys={panel.keys}
              onClose={panel.close}
              said={
                left && (
                  <p
                    ref={leavesFocus}
                    className={`body ${controls.moved} ${styles.left}`}
                  >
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
                )
              }
            />
          )}
        </>
      )}
    </>
  );
}

function JobsTable({
  loading,
  failed,
  rows,
  shown,
  current,
  onOpen,
  empty,
  emptyAction,
}: {
  loading: boolean;
  // What says that they could not be read.
  failed: React.ReactNode;
  rows: Row[];
  // The filter chosen above: a job's status is said where it says more than that.
  shown: Preset;
  // The job open beside the list.
  current: string | undefined;
  onOpen: (jobId: string) => void;
  empty: string;
  emptyAction: React.ReactNode;
}) {
  const { t } = useStrings();
  const status = (row: Row) => (
    <StatusBadge {...JOB_LOOK[row.status]} label={t.jobStatus[row.status]} />
  );
  const unplaced = (row: Row) => row.location === null && row.status === "open";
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
      cell: (row) => (
        <Link href={`/customers?customer=${row.customer.id}`}>{row.customer.name}</Link>
      ),
    },
    ...(shown === "all" ? [{ key: "status", header: t.status, cell: status }] : []),
    {
      key: "address",
      header: t.address,
      under: { column: "job", named: t.both.jobAddress },
      empty: (row) => !row.address && !unplaced(row) && shows(shown, row),
      // Its street, and the whole address in a narrow row, which has the line for it. An open
      // job with no location is marked: the clock cannot find it. A job opened by its address
      // from outside the filter says its status here.
      cell: (row) => (
        <span className={styles.address}>
          {row.address && (
            <span>
              <span className={table.forWide}>{streetOf(row.address)}</span>
              <span className={table.forNarrow}>{row.address}</span>
            </span>
          )}
          {unplaced(row) && <StatusBadge tone="attention" label={t.noLocation} />}
          {!shows(shown, row) && status(row)}
        </span>
      ),
    },
    {
      key: "week",
      header: t.jobForm.hoursWeek,
      number: true,
      cell: (row) => hours(row.hours.week),
      // Both figures on one line, each with its own words.
      narrow: { cell: (row) => <HoursLine of={row.hours} /> },
    },
    {
      key: "toDate",
      header: t.jobForm.hoursToDate,
      number: true,
      cell: (row) => hours(row.hours.toDate),
      narrow: { at: "none" },
    },
    {
      key: "edit",
      header: t.edit,
      hiddenHeader: true,
      cell: () => t.jobForm.editShort,
      // Named "Edit <job>": the word it shows, then whose.
      open: (row) => ({
        label: t.jobForm.edit(row.name),
        onOpen: () => onOpen(row.id),
      }),
      action: true,
    },
  ];
  return (
    <DataTable
      className={styles.jobs}
      caption={t.jobs}
      columns={columns}
      loading={loading}
      failed={failed}
      rows={rows}
      rowKey={(row) => row.id}
      current={current}
      empty={empty}
      emptyAction={emptyAction}
    />
  );
}

function CreateForm({
  customers,
  onDone,
}: {
  customers: Customers;
  // `stands`: whether the form was still open when the answer came. One opened since stays.
  onDone: (name: string, lookup: Lookup, stands: boolean) => void;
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
  const onScreen = useOnScreen();
  const sayNo = useSayNo();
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
          const id = idFor("customer", contact);
          const answer = await addCustomer.mutateAsync({ id, ...contact });
          if (answer.result === "rejected") {
            answered("customer", id);
            return sayNo(t.addJob, t.requestFailed, setNote);
          }
          customerId = answer.customer.id;
          setMade({ name, id: customerId });
          void queryClient.invalidateQueries(trpc.customer.pathFilter());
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
      const id = idFor("job", sent);
      const answer = await create.mutateAsync({ id, ...sent });
      answered("job", id);
      if (answer.result === "rejected") {
        // Deactivated since it was made, it is done with: the next press makes another.
        if (answer.code === "customer_inactive") {
          answered("customer", customerId);
          setMade(null);
        }
        return sayNo(t.addJob, reason(t, answer.code, "facts"), setNote);
      }
      // Only now: until the job is there, the same words in a form opened anew are the same
      // customer, and so the same job.
      answered("customer", customerId);
      void queryClient.invalidateQueries(trpc.job.pathFilter());
      setFacts(EMPTY);
      const lookup = answer.result === "created" ? answer.lookup : null;
      onDone(answer.job.name, lookup, onScreen());
    } catch (error) {
      sayNo(t.addJob, writeFailed(t, error), setNote);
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
