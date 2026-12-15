"use client";

// The job page: one page that says where a job stands, from `job.read` in one call.
//
// A row of four steps, each derived by the server and never stored: Scheduled, Hours
// recorded, Invoiced, Paid. The first step not reached carries the page's one main
// action, where there is one for the office to take: Schedule, or Create invoice. Hours
// are the crew's to record and a payment is noted on the invoice itself.
//
// Then the people of the job (scheduled this week, on it now, their hours on it, a link
// that dials, a link to their week in Hours), the job's invoices with their state, and
// the details: customer, address, notes, location, status, with the way to edit them.
// Every figure is the server's.
import { pinUrl, whatsAppLink } from "@trader/api/contract";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import controls from "../../../controls.module.css";
import { DataTable, type Column } from "../../../data-table";
import { blocking, codeOf, EmptyState, Failure, RefreshFailed } from "../../../failure";
import { hours, signInPhone } from "../../../format";
import { useStrings } from "../../../i18n";
import { LoadingRows } from "../../../loading-rows";
import { Note } from "../../../note";
import { PageHeader } from "../../../page-header";
import { StatusBadge, type Tone } from "../../../status-badge";
import { useTRPC } from "../../../trpc";
import { uuidv7 } from "../../../uuidv7";
import { locationText } from "../location";
import { STATUS_TONES } from "../../invoices/invoices-screen";
import styles from "./job.module.css";
import table from "../../../table.module.css";
import { WriteButton } from "../../../write-button";

const STEPS = ["scheduled", "hoursRecorded", "invoiced", "paid"] as const;
type Step = (typeof STEPS)[number];
const JOB_TONES: Record<"open" | "complete" | "archived", Tone> = {
  open: "active",
  complete: "done",
  archived: "neutral",
};

export function JobScreen({ jobId, signInHref }: { jobId: string; signInHref: string }) {
  const { t, f } = useStrings();
  const s = t.jobPage;
  const trpc = useTRPC();
  const router = useRouter();
  const queryClient = useQueryClient();
  const read = useQuery(trpc.job.read.queryOptions({ jobId }));
  const [note, setNote] = useState<string | null>(null);
  // The draft's id, kept while the page is open: a press sent again is the same draft.
  const [draftId] = useState(uuidv7);
  const draft = useMutation(
    trpc.invoice.create.mutationOptions({
      onSuccess: (answer) => {
        if (answer.result === "rejected") {
          setNote(t.requestFailed);
          return;
        }
        void queryClient.invalidateQueries(trpc.invoice.pathFilter());
        void queryClient.invalidateQueries(trpc.job.pathFilter());
        router.push(`/invoices/${draftId}`);
      },
      onError: () => setNote(t.requestFailed),
    }),
  );
  const back = (
    <p className={styles.back}>
      <Link href="/jobs">{s.back}</Link>
    </p>
  );
  if (read.isPending) {
    return (
      <>
        {back}
        <LoadingRows />
      </>
    );
  }
  if (blocking([read]) !== undefined || read.data === undefined) {
    return (
      <>
        {back}
        {codeOf(read.error) === "FORBIDDEN" ? (
          <EmptyState text={s.gone} />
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
  const page = read.data;
  const job = page.job;
  // A job that is no longer open takes no more shifts: its steps start at its hours, and
  // with none recorded it says so rather than waiting for them.
  const steps =
    job.status === "open" ? STEPS : STEPS.filter((step) => step !== "scheduled");
  const first = steps.find((step) => !page.steps[step]) ?? null;
  const closedWithoutHours = job.status !== "open" && first === "hoursRecorded";
  const draftOf = page.invoices.find((i) => i.state === "draft");
  type Person = (typeof page.people)[number];
  type Invoice = (typeof page.invoices)[number];

  const people: Column<Person>[] = [
    { key: "name", header: t.name, cell: (p) => p.person.name },
    {
      key: "state",
      header: t.status,
      empty: (p) => !p.onItNow && !p.scheduledThisWeek,
      cell: (p) => (
        <span className={styles.badges}>
          {p.onItNow && <StatusBadge tone="active" label={s.onItNow} />}
          {p.scheduledThisWeek && (
            <StatusBadge tone="neutral" label={s.scheduledThisWeek} />
          )}
        </span>
      ),
    },
    {
      key: "week",
      header: t.jobForm.hoursWeek,
      number: true,
      cell: (p) => hours(p.hours.week),
    },
    {
      key: "toDate",
      header: t.jobForm.hoursToDate,
      number: true,
      cell: (p) => hours(p.hours.toDate),
    },
    {
      key: "whatsapp",
      header: t.todayScreen.whatsApp,
      // Stacked, the number is named for where it leads: "WhatsApp (401) 555-0104".
      labeled: true,
      empty: (p) => whatsAppLink(p.person.phone) === null,
      cell: (p) =>
        whatsAppLink(p.person.phone) === null ? (
          ""
        ) : (
          <a href={whatsAppLink(p.person.phone)!} target="_blank" rel="noreferrer">
            {signInPhone(p.person.phone ?? "")}
            <span className="visually-hidden">{`, ${t.todayScreen.whatsAppOf(p.person.name)}`}</span>
          </a>
        ),
    },
    {
      key: "week-link",
      header: t.nav.hours,
      cell: (p) => (
        <Link href={`/hours?person=${p.person.id}`}>{t.personPanel.theirWeek}</Link>
      ),
    },
  ];
  const invoices: Column<Invoice>[] = [
    {
      key: "number",
      header: t.invoices.number,
      cell: (i) => (
        // The row's name, a whole row tall, as the Invoices list draws it.
        <Link className={table.rowLink} href={`/invoices/${i.id}`}>
          {i.number === null ? t.invoices.states.draft : t.invoices.invoiceNo(i.number)}
        </Link>
      ),
    },
    {
      key: "state",
      header: t.invoices.statusHeader,
      cell: (i) => (
        <StatusBadge tone={STATUS_TONES[i.status]} label={t.invoices.status[i.status]} />
      ),
    },
    {
      key: "total",
      header: t.invoices.total,
      number: true,
      cell: (i) => f.money(i.totalCents, i.currency),
    },
    {
      key: "owed",
      header: t.invoices.owed,
      number: true,
      empty: (i) => i.state !== "issued",
      cell: (i) => (i.state === "issued" ? f.money(i.owedCents, i.currency) : ""),
    },
  ];

  // The first step not reached carries the page's one main action, in the header's row.
  const action =
    first === "scheduled" ? (
      <Link className={controls.primary} href="/schedule">
        {s.schedule}
      </Link>
    ) : first === "invoiced" && draftOf !== undefined ? (
      // A job has one draft at a time from here: its own, opened, not another made.
      <Link className={controls.primary} href={`/invoices/${draftOf.id}`}>
        {s.openDraft}
      </Link>
    ) : first === "invoiced" ? (
      <WriteButton
        type="button"
        className={controls.primary}
        pending={draft.isPending}
        onClick={() => {
          setNote(null);
          draft.mutate({ id: draftId, jobId: job.id, currency: "USD" });
        }}
      >
        {s.createInvoice}
      </WriteButton>
    ) : undefined;

  return (
    <>
      <title>{`${job.name} · ${t.nav.jobs} · TRADER`}</title>
      <PageHeader
        above={back}
        title={job.name}
        lead={job.customer.name}
        badge={
          <StatusBadge tone={JOB_TONES[job.status]} label={t.jobStatus[job.status]} />
        }
        actions={action}
      />
      <RefreshFailed reads={[read]} />

      <section aria-labelledby="job-steps" className={styles.part}>
        <h2 id="job-steps" className="visually-hidden">
          {s.steps}
        </h2>
        <ol className={styles.steps}>
          {steps.map((step: Step) => (
            <li
              key={step}
              data-step={step}
              data-reached={page.steps[step] ? "yes" : "no"}
            >
              <StatusBadge
                tone={page.steps[step] ? "done" : "neutral"}
                label={page.steps[step] ? s.step[step] : s.notYet(s.step[step])}
              />
            </li>
          ))}
        </ol>
        {first === "hoursRecorded" && (
          <p className="secondary">
            {closedWithoutHours ? s.noHoursClosed : s.waitingForHours}
          </p>
        )}
        {first === "paid" && <p className="secondary">{s.waitingForPayment}</p>}
        <Note text={note} />
      </section>

      <section aria-labelledby="job-people" className={styles.part}>
        <h2 id="job-people" className="heading">
          {s.people}
        </h2>
        <p className={`secondary ${styles.line}`}>
          {s.hoursLine(hours(page.hours.week), hours(page.hours.toDate))}
        </p>
        <DataTable
          caption={s.people}
          className={styles.people}
          columns={people}
          rows={page.people}
          rowKey={(p) => p.person.id}
          empty={s.noPeople}
        />
      </section>

      <section aria-labelledby="job-invoices" className={styles.part}>
        <h2 id="job-invoices" className="heading">
          {t.invoices.title}
        </h2>
        <DataTable
          caption={t.invoices.title}
          columns={invoices}
          rows={page.invoices}
          rowKey={(i) => i.id}
          empty={s.noInvoices}
        />
      </section>

      <section aria-labelledby="job-details" className={styles.part}>
        <h2 id="job-details" className="heading">
          {t.details}
        </h2>
        <dl className={styles.details}>
          <dt>{t.customer}</dt>
          <dd>{job.customer.name}</dd>
          <dt>{t.address}</dt>
          <dd>{job.address ?? s.none}</dd>
          <dt>{t.jobForm.notes}</dt>
          <dd className={styles.notes}>{job.notes ?? s.none}</dd>
          <dt>{s.location}</dt>
          <dd>
            {job.location === null ? (
              s.none
            ) : (
              <>
                {s.locationIs(locationText(job.location), job.location.radiusM)}
                {/* Where it came from, and the pin on Google's own map, opened by the
                    person: the office loads nothing of Google's. */}
                {job.locationSource !== null && (
                  <span className={`secondary ${styles.source}`}>
                    {s.locationFrom[job.locationSource]}
                  </span>
                )}
                <a
                  className={`${controls.linkTarget} ${styles.source}`}
                  href={pinUrl(job.location.lat, job.location.lng)}
                  target="_blank"
                  rel="noreferrer"
                >
                  {s.checkPin}
                </a>
              </>
            )}
          </dd>
          <dt>{t.status}</dt>
          <dd>{t.jobStatus[job.status]}</dd>
        </dl>
        <p className={styles.action}>
          <Link
            className={controls.secondary}
            href={`/jobs?status=all&job=${job.id}&from=page`}
          >
            {s.edit}
          </Link>
        </p>
      </section>
    </>
  );
}
