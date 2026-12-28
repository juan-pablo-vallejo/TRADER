"use client";

// The job page: one page that says where a job stands, from `job.read` in one call. Every
// figure is the server's.
//
// The band says whose job it is and its hours. Then its steps, each derived by the server and
// never stored, with the one thing to do next at their end (steps.ts): Schedule, Create
// invoice, its draft, or the invoice that is owed. Below 768 px the act stands in the bar at
// the window's foot (foot-bar.tsx). Then the people of the job (scheduled this
// week, on it now, their hours on it, their WhatsApp, a link to their week in Hours) and its
// invoices, with its details beside them, or under them where the window is narrow. Edit opens
// the job's panel (job-editor.tsx) over this page.
import { pinUrl, whatsAppLink } from "@trader/api/contract";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ReactNode, useRef, useState } from "react";

import controls from "../../../controls.module.css";
import { DataTable, type Column } from "../../../data-table";
import {
  codeOf,
  EmptyState,
  Failure,
  RefreshFailed,
  useBlocking,
} from "../../../failure";
import { FootBar } from "../../../foot-bar";
import { hours, signInPhone } from "../../../format";
import { useStrings } from "../../../i18n";
import { useSayNo } from "../../../late-words";
import { LoadingRows } from "../../../loading-rows";
import { Note } from "../../../note";
import { PageHeader } from "../../../page-header";
import { writeFailed } from "../../../refusal";
import { StatusBadge } from "../../../status-badge";
import { INVOICE_LOOK, JOB_LOOK } from "../../../status-look";
import { useTRPC } from "../../../trpc";
import { useOnScreen } from "../../../use-on-screen";
import { usePanel } from "../../../use-url-filters";
import { uuidv7 } from "../../../uuidv7";
import { HoursLine } from "../hours-line";
import { JobPanel, useCustomers } from "../job-editor";
import { locationText } from "../location";
import { StepMark } from "../../../steps";
import { standingOf } from "../steps";
import { BackTo } from "../../way-back";
import styles from "./job.module.css";
import table from "../../../table.module.css";
import { WriteButton } from "../../../write-button";

// The job's panel over its page: opened to edit it, or at its location.
const EDITING: Record<"do", string> = { do: "" };

export function JobScreen({ jobId }: { jobId: string }) {
  const { t, f } = useStrings();
  const s = t.jobPage;
  const trpc = useTRPC();
  const router = useRouter();
  const read = useQuery(trpc.job.read.queryOptions({ jobId }));
  // A list that was read before knows its name, its state and whose it is.
  const lists = useQuery(trpc.job.list.queryOptions(undefined, { enabled: false }));
  const failed = useBlocking([read]);
  const customers = useCustomers();
  const panel = usePanel(EDITING);
  const [note, setNote] = useState<string | null>(null);
  const invoicesHeading = useRef<HTMLHeadingElement>(null);
  // The draft's id, kept while the page is open: a press sent again is the same draft.
  const [draftId] = useState(uuidv7);
  const queryClient = useQueryClient();
  const onScreen = useOnScreen();
  const sayNo = useSayNo();
  const draft = useMutation(
    trpc.invoice.create.mutationOptions({
      onSuccess: (answer) => {
        if (answer.result === "rejected")
          return sayNo(s.createInvoice, t.requestFailed, setNote);
        // The page left by then, it takes nobody to the draft: the list has it.
        if (onScreen()) router.push(`/invoices/${draftId}`);
        else void queryClient.invalidateQueries(trpc.invoice.pathFilter());
      },
      onError: (error) => sayNo(s.createInvoice, writeFailed(t, error), setNote),
    }),
  );
  const back = <BackTo list="/jobs" name={t.nav.jobs} record={jobId} />;
  type Known = NonNullable<typeof lists.data>[number];
  const headOf = (job: Pick<Known, "name" | "status" | "customer">) => ({
    title: job.name,
    badge: <StatusBadge {...JOB_LOOK[job.status]} label={t.jobStatus[job.status]} />,
    under: (
      <Link href={`/customers?customer=${job.customer.id}`}>{job.customer.name}</Link>
    ),
  });
  if (failed === undefined && read.isPending) {
    const known = lists.data?.find((job) => job.id === jobId);
    return (
      <>
        <PageHeader
          above={back}
          {...(known === undefined
            ? { titles: <h1 className="visually-hidden">{t.job}</h1> }
            : headOf(known))}
          facts={[
            { label: s.thisWeek, value: "", awaited: true },
            { label: s.toDate, value: "", awaited: true },
          ]}
        />
        <LoadingRows />
      </>
    );
  }
  if (failed !== undefined || read.data === undefined) {
    const gone = codeOf(failed?.error) === "FORBIDDEN";
    return (
      <>
        {gone && <title>{`${s.gone} · TRADER`}</title>}
        <PageHeader above={back} title={gone ? s.gone : t.job} focusTitle={gone} />
        {gone ? (
          <EmptyState text={t.fallback.notFoundBody} />
        ) : (
          <Failure error={failed?.error} onRetry={() => failed?.again()} />
        )}
      </>
    );
  }
  const page = read.data;
  const job = page.job;
  const standing = standingOf({
    status: job.status,
    steps: page.steps,
    invoices: page.invoices,
  });
  const { drafts, owed } = standing;
  const money = (sums: readonly { currency: string; cents: number }[]) =>
    sums.map((sum) => f.money(sum.cents, sum.currency)).join(" + ");
  type Person = (typeof page.people)[number];
  type Invoice = (typeof page.invoices)[number];

  const people: Column<Person>[] = [
    {
      key: "name",
      header: t.person,
      // What holds for the person here: on it now beside the name, their shift under it.
      cell: (p) => (
        <span className={styles.person}>
          <span className={styles.named}>
            {p.person.name}
            {p.onItNow && <StatusBadge tone="active" label={s.onItNow} />}
          </span>
          {p.scheduledThisWeek && (
            <span className={`secondary ${styles.quiet}`}>{s.scheduledThisWeek}</span>
          )}
        </span>
      ),
    },
    {
      key: "whatsapp",
      header: t.todayScreen.whatsApp,
      empty: (p) => whatsAppLink(p.person.phone) === null,
      cell: (p) =>
        whatsAppLink(p.person.phone) === null ? (
          ""
        ) : (
          <a
            className={table.whole}
            href={whatsAppLink(p.person.phone)!}
            target="_blank"
            rel="noreferrer"
          >
            <span>
              {signInPhone(p.person.phone ?? "")}
              {/* With no column's name over it, the number says where it leads. */}
              <span className={table.forNarrow}>{` · ${t.todayScreen.whatsApp}`}</span>
            </span>
            <span className="visually-hidden">{`, ${t.todayScreen.whatsAppOf(p.person.name)}`}</span>
          </a>
        ),
    },
    {
      key: "week",
      header: t.jobForm.hoursWeek,
      number: true,
      cell: (p) => hours(p.hours.week),
      narrow: { cell: (p) => <HoursLine of={p.hours} /> },
    },
    {
      key: "toDate",
      header: t.jobForm.hoursToDate,
      number: true,
      cell: (p) => hours(p.hours.toDate),
      narrow: { at: "none" },
    },
    {
      key: "week-link",
      header: t.nav.hours,
      hiddenHeader: true,
      cell: (p) => (
        <Link className={table.whole} href={`/hours?person=${p.person.id}`}>
          {t.personPanel.theirWeek}
        </Link>
      ),
    },
  ];
  const invoices: Column<Invoice>[] = [
    {
      key: "number",
      header: t.invoices.number,
      cell: (i) => (
        // The row's name, a whole row tall, as the Invoices list draws it.
        <Link className={`${table.rowLink} ${table.whole}`} href={`/invoices/${i.id}`}>
          {i.number === null ? t.invoices.status.draft : t.invoices.invoiceNo(i.number)}
        </Link>
      ),
    },
    {
      key: "total",
      header: t.invoices.total,
      number: true,
      cell: (i) => f.money(i.totalCents, i.currency),
      narrow: {
        at: "right",
        cell: (i) => (
          <>
            {f.money(i.totalCents, i.currency)}
            <span className={`secondary ${styles.quiet}`}>{t.invoices.total}</span>
          </>
        ),
      },
    },
    {
      key: "owed",
      header: t.invoices.owed,
      number: true,
      empty: (i) => i.state !== "issued",
      cell: (i) => (i.state === "issued" ? f.money(i.owedCents, i.currency) : ""),
    },
    // Last, as in the Invoices list: the row's chevron stands after a word, not a figure.
    {
      key: "state",
      header: t.invoices.statusHeader,
      cell: (i) => (
        <StatusBadge {...INVOICE_LOOK[i.status]} label={t.invoices.status[i.status]} />
      ),
      narrow: { at: "beside" },
    },
  ];

  // Making its invoice, or opening the draft it has: red at the end of the steps, outlined
  // beside the invoices, and never in both places. Below 768 px the bar holds one act: the
  // steps' where they have one, else this one, outlined still.
  const billing = (act: "create" | "draft" | null, look: string | undefined) =>
    act === null ? null : act === "draft" ? (
      <Link className={look} href={`/invoices/${drafts.all[0]!.id}`}>
        {s.openDraft}
      </Link>
    ) : (
      <WriteButton
        type="button"
        className={look}
        pending={draft.isPending}
        onClick={() => {
          setNote(null);
          draft.mutate({ id: draftId, jobId: job.id, currency: "USD" });
        }}
      >
        {s.createInvoice}
      </WriteButton>
    );
  const only = owed.on.length === 1 ? owed.on[0]! : null;
  const main = ["schedule", "create", "draft"].includes(standing.act ?? "");
  const beside = billing(standing.beside, controls.secondary);
  let end: ReactNode = null;
  if (standing.act === "schedule")
    end = (
      <Link className={controls.primary} href="/schedule">
        {s.schedule}
      </Link>
    );
  else if (standing.act === "create" || standing.act === "draft")
    end = billing(standing.act, controls.primary);
  else if (standing.act === "wait" || standing.act === "over")
    end = (
      <p className={`secondary ${standing.act === "wait" ? styles.waited : ""}`}>
        {standing.act === "wait" ? s.waitingForHours : s.noHoursClosed}
      </p>
    );
  else if (standing.act === "owed")
    end =
      only !== null ? (
        <Link className={controls.linkTarget} href={`/invoices/${only.id}`}>
          {s.owedOne(money(owed.total), t.invoices.invoiceNo(only.number ?? 0))}
        </Link>
      ) : (
        <a
          className={controls.linkTarget}
          href="#job-invoices"
          onClick={(e) => {
            e.preventDefault();
            invoicesHeading.current?.focus();
          }}
        >
          {s.owedMany(money(owed.total), owed.on.length)}
        </a>
      );
  const under = (step: (typeof standing.steps)[number]): string | null =>
    step.step === "hoursRecorded" && step.passed
      ? s.noHoursYet
      : step.step === "invoiced" && step.is === "next" && drafts.all.length > 0
        ? s.drafts(drafts.all.length, money(drafts.total))
        : null;

  return (
    <>
      <title>{`${job.name} · ${t.nav.jobs} · TRADER`}</title>
      <PageHeader
        above={back}
        {...headOf(job)}
        facts={[
          { label: s.thisWeek, value: t.hoursValue(hours(page.hours.week)) },
          { label: s.toDate, value: t.hoursValue(hours(page.hours.toDate)) },
        ]}
      />
      <RefreshFailed reads={[read]} />
      {/* Why no invoice was made: over the steps and the invoices, whichever has the button. */}
      <Note text={note} />

      <section aria-labelledby="job-steps" className={styles.steps}>
        <h2 id="job-steps" className="visually-hidden">
          {s.steps}
        </h2>
        <ol aria-labelledby="job-steps">
          {standing.steps.map((step) => (
            <li key={step.step} data-step={step.step} data-is={step.is}>
              <StepMark is={step.is} />
              {step.is === "next" ? (
                <span>{s.next[step.step]}</span>
              ) : (
                <>
                  <span aria-hidden="true">{s.step[step.step]}</span>
                  <span className="visually-hidden">
                    {step.is === "done"
                      ? s.done(s.step[step.step])
                      : s.notYet(s.step[step.step])}
                  </span>
                </>
              )}
              {step.is === "next" && standing.act === "wait" && (
                <span className={`secondary ${styles.waiting}`}>{s.waitingForHours}</span>
              )}
              {under(step) !== null && (
                <span className={`secondary ${styles.quiet}`}>{under(step)}</span>
              )}
            </li>
          ))}
        </ol>
        {end !== null && (
          <div className={styles.end}>{main ? <FootBar>{end}</FootBar> : end}</div>
        )}
      </section>

      <div className={styles.columns}>
        <div className={styles.column}>
          <section aria-labelledby="job-people" className={styles.part}>
            <div className={styles.partHead}>
              <h2 id="job-people" className="heading">
                {s.people}
              </h2>
            </div>
            <DataTable
              className={styles.people}
              caption={s.people}
              columns={people}
              rows={page.people}
              rowKey={(p) => p.person.id}
              empty={s.noPeople}
              part
            />
          </section>

          <section aria-labelledby="job-invoices" className={styles.part}>
            <div className={styles.partHead}>
              <h2
                ref={invoicesHeading}
                id="job-invoices"
                tabIndex={-1}
                className="heading"
              >
                {t.invoices.title}
              </h2>
              {main || beside === null ? beside : <FootBar>{beside}</FootBar>}
            </div>
            <DataTable
              caption={t.invoices.title}
              columns={invoices}
              rows={page.invoices}
              rowKey={(i) => i.id}
              empty={s.noInvoices}
              part
            />
          </section>
        </div>

        <section aria-labelledby="job-details" className={styles.part}>
          <div className={styles.partHead}>
            <h2 id="job-details" className="heading">
              {t.details}
            </h2>
            <button
              type="button"
              className={`${controls.textAction} ${styles.edit}`}
              aria-label={t.jobForm.edit(job.name)}
              data-opens="edit"
              onClick={() => panel.show({ do: "edit" })}
            >
              {t.edit}
            </button>
          </div>
          <dl className={styles.details}>
            <div>
              <dt className="secondary">{t.address}</dt>
              <dd>{job.address ?? s.none}</dd>
            </div>
            <div>
              <dt className="secondary">{s.location}</dt>
              <dd>
                {job.location !== null ? (
                  <>
                    {s.locationIs(locationText(job.location), job.location.radiusM)}
                    {/* Where it came from, and the pin on Google's own map, opened by the
                        person: the office loads nothing of Google's. */}
                    {job.locationSource !== null && (
                      <span className={`secondary ${styles.quiet}`}>
                        {s.locationFrom[job.locationSource]}
                      </span>
                    )}
                    <a
                      className={controls.linkTarget}
                      href={pinUrl(job.location.lat, job.location.lng)}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {s.checkPin}
                    </a>
                  </>
                ) : job.status !== "open" ? (
                  s.none
                ) : (
                  <>
                    <StatusBadge plain tone="attention" label={s.noLocationYet} />
                    <button
                      type="button"
                      className={controls.secondary}
                      onClick={() => panel.show({ do: "location" })}
                    >
                      {s.setLocation}
                    </button>
                  </>
                )}
              </dd>
            </div>
            <div>
              <dt className="secondary">{t.jobForm.notes}</dt>
              <dd className={styles.notes}>{job.notes ?? s.none}</dd>
            </div>
          </dl>
        </section>
      </div>

      {["edit", "location"].includes(panel.values.do) && (
        <JobPanel
          job={job}
          customers={customers}
          startAt={panel.values.do === "location" ? "location" : undefined}
          opensFrom="edit"
          keys={panel.keys}
          onClose={panel.close}
        />
      )}
    </>
  );
}
