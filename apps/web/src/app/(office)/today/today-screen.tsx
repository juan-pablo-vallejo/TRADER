"use client";

// Today, where the office opens: what needs attention and who is where, and money beside them
// in a window with the room. Needs attention holds only a thing with an action, ten rows at
// most.
//
// It reads `overview.today` (api overview/today.ts) and names a person's status with the
// function the phone's Crew tab uses (today-view.ts). Every figure is the server's. It is
// read again each minute while the page is open, and the minute that turns a person late
// is the page's clock (now.tsx), which the server's render and the browser's first share.
import { whatsAppLink } from "@trader/api/contract";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import type { ReactNode } from "react";

import { PasskeyBand } from "../../clerk-passkeys";
import controls from "../../controls.module.css";
import { DataTable } from "../../data-table";
import { WhatsAppMark } from "../../whatsapp-mark";
import { blocking, EmptyState, Failure, RefreshFailed } from "../../failure";
import { useStrings } from "../../i18n";
import { LoadingRows } from "../../loading-rows";
import { useInstant } from "../../now";
import { PageHeader } from "../../page-header";
import { useClerkOn } from "../../providers";
import { StatusBadge } from "../../status-badge";
import { useTRPC } from "../../trpc";
import { useCompanyZone } from "../../use-company-zone";
import {
  attentionShown,
  bands,
  cardCounts,
  correctHref,
  minuteOf,
  nextShift,
  todayFigures,
  type Today,
} from "./today-view";
import styles from "./today.module.css";

const REFRESH_MS = 60_000;

export function TodayScreen() {
  const { t, f } = useStrings();
  const s = t.todayScreen;
  const trpc = useTRPC();
  const clerkOn = useClerkOn();
  const read = useQuery(
    trpc.overview.today.queryOptions(undefined, { refetchInterval: REFRESH_MS }),
  );
  // The minute moves a person from expected to late without a new answer.
  const { at: now, day } = useInstant();
  const zone = useCompanyZone();
  const failed = blocking([read]) !== undefined;
  const today = failed ? undefined : read.data;
  const minute = today === undefined ? "" : minuteOf(today, now);
  const figures = today === undefined ? undefined : todayFigures(today, minute);
  // A figure's name stands from the first frame, over a bar until the figures are read.
  const figure = (label: string, value: ReactNode) =>
    figures === undefined ? { label, value: "", awaited: true } : { label, value };
  return (
    <>
      <PageHeader
        title={s.title}
        beside={
          <p className={styles.asOf}>
            {today === undefined ? (
              // Its room, by the company's clock: in a narrow window it is a line of its own.
              <span className={controls.held}>
                {f.weekDay(day)} · {s.asOf(f.clock(new Date(now), zone))}
              </span>
            ) : (
              <>
                {f.weekDay(today.today)}
                {/* A refresh that failed says as of when, in the line under this one. */}
                {!read.isError && ` · ${s.asOf(f.clock(today.asOf, today.timezone))}`}
              </>
            )}
          </p>
        }
        // While the page did not load they are left out, and their room is kept.
        factPending={failed ? 4 : false}
        factFailed={failed}
        {...(!failed && {
          facts: [
            figure(s.onTheClock, String(figures?.working)),
            figure(s.expected, String(figures?.expected)),
            figure(t.crewStatus.late, String(figures?.late)),
            figure(
              s.owed,
              // One amount per currency; the office's zero when nothing is owed, as
              // Invoices' title row says it.
              <Link href="/invoices?show=outstanding">
                {figures?.owed.length === 0 && f.money(0, "USD")}
                {figures?.owed.map((o, i) => (
                  <span key={o.currency}>
                    {i > 0 && "+ "}
                    {f.money(o.cents, o.currency)}
                  </span>
                ))}
              </Link>,
            ),
          ],
        })}
      />
      {clerkOn && <PasskeyBand />}
      {read.isPending ? (
        <LoadingRows />
      ) : today === undefined ? (
        <Failure error={read.error} onRetry={() => void read.refetch()} />
      ) : (
        <>
          <RefreshFailed reads={[read]} />
          <Shown today={today} minute={minute} />
        </>
      )}
    </>
  );
}

// A part of the page: its title and count, and under them what it holds.
function Part({
  id,
  title,
  count,
  children,
}: {
  id: string;
  title: string;
  count?: number;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id}>
      <div className={styles.head}>
        <h2 id={id} className="heading">
          {title}
        </h2>
        {count !== undefined && <span className={styles.count}>{count}</span>}
      </div>
      {children}
    </section>
  );
}

// One line of who is where: the person, the job, and the time that says the most of them.
type Line = {
  key: string;
  group: string;
  name: string;
  jobId: string | null;
  time: string;
  paused?: boolean;
  // Two lines on a phone: a break over the time, or a day over its time.
  two?: boolean;
};

function Shown({ today, minute }: { today: Today; minute: string }) {
  const { t, f } = useStrings();
  const s = t.todayScreen;
  const trpc = useTRPC();
  // A day with nobody and no job on it may be a company that has not begun. Only then are
  // its people and jobs read, to say so and show the way on: a working day reads neither.
  const idle =
    today.people.length === 0 && today.earlier.length === 0 && today.jobs.length === 0;
  const listed = useQuery(trpc.people.list.queryOptions(undefined, { enabled: idle }));
  const jobs = useQuery(trpc.job.list.queryOptions(undefined, { enabled: idle }));
  const unbegun =
    idle &&
    listed.data !== undefined &&
    jobs.data !== undefined &&
    // Nobody but the admin who is looking.
    listed.data.filter((p) => p.deactivatedAt === null).length <= 1 &&
    jobs.data.length === 0;
  const zone = today.timezone;
  const jobName = new Map(today.jobs.map((j) => [j.id, j.name]));
  const job = (id: string) => jobName.get(id) ?? "";
  // The catalog's words round a job's name, with the name a link to the job's page. They are
  // kept whole, in either language: the name is found in them and only it links.
  const withJob = (words: string, id: string) => {
    const name = job(id);
    const at = name === "" ? -1 : words.indexOf(name);
    if (at < 0) return words;
    return (
      <>
        {words.slice(0, at)}
        <Link href={`/jobs/${id}`}>{name}</Link>
        {words.slice(at + name.length)}
      </>
    );
  };
  const { rows: shown, places, more, moreHref } = attentionShown(today, minute);
  const { working, expected, done } = bands(today, minute);
  const counts = cardCounts(today, minute);
  const lines: Line[] = [
    ...working.map((p) => ({
      key: p.person.id,
      group: s.onTheClock,
      name: p.person.name,
      jobId: p.jobId,
      time:
        p.sinceDay === today.today
          ? s.since(f.clock(p.since, zone))
          : s.sinceDay(f.weekDay(p.sinceDay), f.clock(p.since, zone)),
      paused: p.paused,
      two: p.paused || p.sinceDay !== today.today,
    })),
    ...expected.map((p) => {
      const shift = nextShift(p);
      return {
        key: p.person.id,
        group: s.expected,
        name: p.person.name,
        jobId: shift?.jobId ?? null,
        time: shift === null ? "" : f.wall(shift.start),
      };
    }),
    ...done.map((p) => ({
      key: p.person.id,
      group: s.done,
      name: p.person.name,
      jobId: p.workedJobIds[0] ?? null,
      time: s.worked(f.duration(p.workedMs)),
    })),
  ];

  if (unbegun) {
    // The shared empty state, with the way on: the crew first, its one main button.
    return (
      <div className={controls.card}>
        <EmptyState
          text={s.unbegun}
          action={
            <Link className={controls.primary} href="/people">
              {s.addPeople}
            </Link>
          }
          second={
            <Link className={controls.secondary} href="/jobs">
              {s.addJob}
            </Link>
          }
        />
      </div>
    );
  }

  return (
    <div className={styles.board}>
      <div className={styles.parts}>
        <Part id="today-attention" title={s.attention} count={counts.attention}>
          {shown.length + places.length === 0 ? (
            <p className={`${styles.list} ${styles.alone}`}>
              <StatusBadge tone="done" plain label={s.attentionClear} />
            </p>
          ) : (
            <ul className={`${styles.list} ${styles.needs}`}>
              {shown.map((row) => {
                const whatsApp = whatsAppLink(row.person.phone);
                return (
                  <li key={row.key}>
                    <StatusBadge
                      tone="attention"
                      label={row.kind === "open" ? t.stillOpen : t.crewStatus.late}
                    />
                    <div className={styles.what}>
                      <p className="body-strong">{row.person.name}</p>
                      <p className="secondary">
                        {withJob(
                          row.kind === "open"
                            ? s.openSince(job(row.jobId), f.weekDay(row.sinceDay))
                            : s.shiftFrom(job(row.jobId), f.wall(row.start)),
                          row.jobId,
                        )}
                      </p>
                    </div>
                    {row.kind === "open" ? (
                      <Link
                        className={`${controls.secondary} ${styles.word}`}
                        href={correctHref(row)}
                        aria-label={s.correctOf(row.person.name)}
                      >
                        {s.correct}
                      </Link>
                    ) : whatsApp === null ? (
                      <p className={`secondary ${styles.none}`}>
                        {s.noNumber}
                        <span className="visually-hidden">{`, ${row.person.name}`}</span>
                      </p>
                    ) : (
                      <a
                        className={controls.secondary}
                        href={whatsApp}
                        target="_blank"
                        rel="noreferrer"
                        aria-label={s.whatsAppOf(row.person.name)}
                      >
                        <WhatsAppMark label={s.whatsApp} height={20} />
                      </a>
                    )}
                  </li>
                );
              })}
              {places.map((place) => (
                <li key={`unlocated-${place.id}`}>
                  <StatusBadge tone="attention" label={t.noLocation} />
                  <div className={styles.what}>
                    <p className="body-strong">
                      <Link href={`/jobs/${place.id}`}>{place.name}</Link>
                    </p>
                    <p className="secondary">{s.onSchedule}</p>
                  </div>
                  <Link
                    className={`${controls.secondary} ${styles.word}`}
                    href={`/jobs?status=all&job=${place.id}`}
                    aria-label={s.setLocationOf(place.name)}
                  >
                    {s.setLocation}
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {more > 0 && (
            <Link className={`secondary ${styles.on}`} href={moreHref}>
              {s.more(more)}
            </Link>
          )}
        </Part>

        <Part id="today-clock" title={s.whoAndWhere} count={counts.people}>
          {/* With nobody in it the figure at its heading says so. */}
          {lines.length > 0 && (
            <DataTable
              caption={s.whoAndWhere}
              className={styles.who}
              rows={lines}
              rowKey={(line) => line.key}
              groupOf={(line) => ({ key: line.group, heading: line.group })}
              empty=""
              columns={[
                { key: "person", header: t.schedule.person, cell: (line) => line.name },
                {
                  key: "job",
                  header: t.schedule.jobsite,
                  empty: (line) => line.jobId === null,
                  cell: ({ jobId }) =>
                    jobId !== null && <Link href={`/jobs/${jobId}`}>{job(jobId)}</Link>,
                },
                {
                  key: "time",
                  header: s.time,
                  hiddenHeader: true,
                  narrow: { at: "right" },
                  cell: (line) => (
                    <span
                      className={`${styles.time}${line.two === true ? ` ${styles.two}` : ""}`}
                    >
                      {line.paused === true && (
                        <StatusBadge tone="neutral" label={t.crewStatus.break} />
                      )}
                      {line.time}
                    </span>
                  ),
                },
              ]}
            />
          )}
          <Link className={`secondary ${styles.on}`} href="/schedule">
            {s.seeSchedule}
          </Link>
        </Part>
      </div>

      <Part id="today-money" title={s.money}>
        <ul className={`${styles.list} ${styles.money}`}>
          {today.money.overdue.map((o) => (
            <li key={`overdue-${o.currency}`}>
              <Link href="/invoices?show=overdue">{s.overdue}</Link>
              <StatusBadge tone="problem" label={f.money(o.cents, o.currency)} />
            </li>
          ))}
          <li>
            <Link href="/invoices?show=drafts">{s.drafts}</Link>
            <span className={styles.figure}>{today.money.drafts}</span>
          </li>
          <li>
            {/* Complete jobs: the ones counted here are among them. */}
            <Link href="/jobs?status=complete">{s.notInvoiced}</Link>
            <span className={styles.figure}>
              {s.jobsCount(today.money.completeJobsNotInvoiced)}
            </span>
          </li>
        </ul>
      </Part>
    </div>
  );
}
