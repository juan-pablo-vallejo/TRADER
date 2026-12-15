"use client";

// Today, where the office opens. Its title row carries four figures: on the clock now,
// expected, late, and what customers owe. Under it a board of three cards, side by side
// from 1024 px of the page's column and one under the other in this order below that, each
// with its title and a count. Rows and figures, no charts.
//
// Needs attention: sessions left open from an earlier day, each with Correct, which opens
// that day's panel in Hours; and people late for a shift, each with WhatsApp. Then
// jobsites on this week's schedule with no location, each with the way to set one. Ten
// rows at most, then how many more. Only a thing with an action is here, and nothing to
// show is a good state that says so in one line.
//
// Who and where: on the clock now, then who is expected, then who is done; a person's name
// with the job under it as a link, and the time at the right.
//
// Money: what customers owe, what is overdue, how many drafts wait, how many complete jobs
// have no invoice, each a figure named by a link to its own list.
//
// It reads `overview.today` (api overview/today.ts) and names a person's status with the
// function the phone's Crew tab uses (today-view.ts). Every figure is the server's. It is
// read again each minute while the page is open, and the minute that turns a person late
// is the page's clock (now.tsx), which the server's render and the browser's first share.
import { minuteIn, whatsAppLink } from "@trader/api/contract";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import type { ReactNode } from "react";

import { PasskeyBand } from "../../clerk-passkeys";
import controls from "../../controls.module.css";
import { WhatsAppMark } from "../../whatsapp-mark";
import { blocking, EmptyState, Failure, RefreshFailed } from "../../failure";
import { useStrings } from "../../i18n";
import { LoadingRows } from "../../loading-rows";
import { useInstant } from "../../now";
import { PageHeader } from "../../page-header";
import { useClerkOn } from "../../providers";
import { StatusBadge } from "../../status-badge";
import { useTRPC } from "../../trpc";
import {
  attentionShown,
  bands,
  cardCounts,
  fixHref,
  nextShift,
  todayFigures,
  type Person,
  type Today,
} from "./today-view";
import styles from "./today.module.css";

const REFRESH_MS = 60_000;

export function TodayScreen({ signInHref }: { signInHref: string }) {
  const { t, f } = useStrings();
  const s = t.todayScreen;
  const trpc = useTRPC();
  const clerkOn = useClerkOn();
  const read = useQuery(
    trpc.overview.today.queryOptions(undefined, { refetchInterval: REFRESH_MS }),
  );
  // The minute moves a person from expected to late without a new answer.
  const now = useInstant().at;
  const figures =
    read.data === undefined
      ? undefined
      : todayFigures(read.data, minuteIn(new Date(now), read.data.timezone));
  return (
    <>
      <PageHeader
        title={s.title}
        factPending={4}
        {...(figures !== undefined && {
          facts: [
            { label: s.onTheClock, value: String(figures.working) },
            { label: s.expected, value: String(figures.expected) },
            { label: t.crewStatus.late, value: String(figures.late) },
            {
              label: s.owed,
              // One amount per currency; the office's zero when nothing is owed, as
              // Invoices' title row says it.
              value:
                figures.owed.length > 0
                  ? figures.owed.map((o) => f.money(o.cents, o.currency)).join(" + ")
                  : f.money(0, "USD"),
            },
          ],
        })}
      />
      {clerkOn && <PasskeyBand />}
      {read.isPending ? (
        <LoadingRows />
      ) : blocking([read]) !== undefined || read.data === undefined ? (
        <Failure
          error={read.error}
          signInHref={signInHref}
          onRetry={() => void read.refetch()}
        />
      ) : (
        <>
          <RefreshFailed reads={[read]} />
          <Shown today={read.data} now={now} />
        </>
      )}
    </>
  );
}

// A card of the board: its title, the count beside it, and what it holds.
function Card({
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
    <section className={styles.card} aria-labelledby={id}>
      <div className={styles.cardHead}>
        <h2 id={id} className="heading">
          {title}
        </h2>
        {count !== undefined && <span className={styles.count}>{count}</span>}
      </div>
      {children}
    </section>
  );
}

function Shown({ today, now }: { today: Today; now: number }) {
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
  const minute = minuteIn(new Date(now), zone);
  const jobName = new Map(today.jobs.map((j) => [j.id, j.name]));
  const job = (id: string) => jobName.get(id) ?? "";
  // A sentence that names a job, with the name a link to the job's page. The catalog's
  // sentence is kept whole, in either language: the name is found in it and only it links.
  const withJob = (sentence: string, id: string) => withName(sentence, job(id), id);
  const withName = (sentence: string, name: string, id: string) => {
    const at = name === "" ? -1 : sentence.indexOf(name);
    if (at < 0) return sentence;
    return (
      <>
        {sentence.slice(0, at)}
        <Link href={`/jobs/${id}`}>{name}</Link>
        {sentence.slice(at + name.length)}
      </>
    );
  };
  const { rows: shown, places, more, moreHref } = attentionShown(today, minute);
  const { working, expected, done } = bands(today, minute);
  const counts = cardCounts(today, minute);

  // A person's row: their name, the job under it as a link, and the time at the right.
  const person = (p: Person, jobId: string | null, time: string, mark?: ReactNode) => (
    <li
      key={p.person.id}
      data-kind={p.clock.status === "off" ? undefined : p.clock.status}
    >
      <span className={styles.who}>
        <span className="body-strong">
          {p.person.name}
          {mark}
        </span>
        {jobId !== null && job(jobId) !== "" && (
          <Link className={`secondary ${styles.jobLink}`} href={`/jobs/${jobId}`}>
            {job(jobId)}
          </Link>
        )}
      </span>
      <span className={`secondary ${styles.time}`}>{time}</span>
    </li>
  );

  if (unbegun) {
    // The shared empty state, with the way on: the crew first, its one main button.
    return (
      <EmptyState
        text={s.unbegun}
        action={
          <div className={controls.actions}>
            <Link className={controls.primary} href="/people">
              {s.addPeople}
            </Link>
            <Link className={controls.secondary} href="/jobs">
              {s.addJob}
            </Link>
          </div>
        }
      />
    );
  }

  return (
    <>
      <p className={`secondary ${styles.asOf}`}>
        {f.weekDay(today.today)} · {s.asOf(f.clock(today.asOf, zone))}
      </p>

      <div className={styles.board}>
        <Card id="today-attention" title={s.attention} count={counts.attention}>
          {shown.length + places.length === 0 ? (
            <p className={`body ${styles.clear}`} data-clear>
              <StatusBadge tone="done" label={s.attentionClear} />
            </p>
          ) : (
            <ul className={styles.rows}>
              {shown.map((row) =>
                row.kind === "open" ? (
                  <li key={row.key} data-kind="open">
                    <StatusBadge tone="problem" label={t.stillOpen} />
                    <span className={`body ${styles.grow}`}>
                      {withJob(
                        s.stillOpen(
                          row.person.name,
                          job(row.jobId),
                          f.weekDay(row.sinceDay),
                        ),
                        row.jobId,
                      )}
                    </span>
                    <Link
                      className={controls.secondary}
                      href={fixHref(row)}
                      aria-label={s.correctOf(row.person.name)}
                    >
                      {s.correct}
                    </Link>
                  </li>
                ) : (
                  <li key={row.key} data-kind="late">
                    <StatusBadge tone="attention" label={t.crewStatus.late} />
                    <span className={`body ${styles.grow}`}>
                      {withJob(
                        s.late(row.person.name, job(row.jobId), f.wall(row.start)),
                        row.jobId,
                      )}
                    </span>
                    {whatsAppLink(row.person.phone) === null ? (
                      <span className="secondary">{s.noNumber}</span>
                    ) : (
                      <a
                        className={controls.secondary}
                        href={whatsAppLink(row.person.phone)!}
                        target="_blank"
                        rel="noreferrer"
                        aria-label={s.whatsAppOf(row.person.name)}
                      >
                        <WhatsAppMark label={s.whatsApp} height={20} />
                      </a>
                    )}
                  </li>
                ),
              )}
              {places.map((place) => (
                <li key={`unlocated-${place.id}`} data-kind="unlocated">
                  <StatusBadge tone="attention" label={t.noLocation} />
                  <span className={`body ${styles.grow}`}>
                    {withName(s.unlocated(place.name), place.name, place.id)}
                  </span>
                  <Link
                    className={controls.secondary}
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
            <p className={styles.more}>
              <Link href={moreHref}>{s.more(more)}</Link>
            </p>
          )}
        </Card>

        <Card id="today-clock" title={s.whoAndWhere} count={counts.people}>
          <h3 className={`body-strong ${styles.group}`}>
            {s.onTheClock} <span className={styles.groupCount}>{working.length}</span>
          </h3>
          {working.length === 0 ? (
            <p className={`secondary ${styles.none}`}>
              {s.nobodyNow}{" "}
              <Link className={controls.linkTarget} href="/schedule">
                {s.seeSchedule}
              </Link>
            </p>
          ) : (
            <ul className={styles.people}>
              {working.map((p) =>
                p.clock.status === "off"
                  ? null
                  : person(
                      p,
                      p.clock.jobId,
                      p.clock.sinceDay === today.today
                        ? f.clock(p.clock.since, zone)
                        : f.stamp(p.clock.since, zone),
                      p.clock.status === "paused" ? (
                        <>
                          {" "}
                          <StatusBadge tone="neutral" label={t.crewStatus.break} />
                        </>
                      ) : undefined,
                    ),
              )}
            </ul>
          )}
          {expected.length > 0 && (
            <>
              <h3 className={`body-strong ${styles.group}`}>
                {s.expected} <span className={styles.groupCount}>{expected.length}</span>
              </h3>
              <ul className={styles.people}>
                {expected.map((p) => {
                  const shift = nextShift(p);
                  return person(
                    p,
                    shift?.jobId ?? null,
                    shift === null ? "" : f.wall(shift.start),
                  );
                })}
              </ul>
            </>
          )}
          {done.length > 0 && (
            <>
              <h3 className={`body-strong ${styles.group}`}>
                {s.done} <span className={styles.groupCount}>{done.length}</span>
              </h3>
              <ul className={styles.people}>
                {done.map((p) =>
                  person(p, p.workedJobIds[0] ?? null, s.worked(f.duration(p.workedMs))),
                )}
              </ul>
            </>
          )}
        </Card>

        <Card id="today-money" title={s.money}>
          <ul className={styles.money}>
            {today.money.owed.length === 0 ? (
              <li data-kind="owed">
                <Link href="/invoices?show=outstanding">{s.owed}</Link>
                <span className={styles.figure}>{f.money(0, "USD")}</span>
              </li>
            ) : (
              today.money.owed.map((o) => (
                <li key={o.currency} data-kind="owed">
                  <Link href="/invoices?show=outstanding">{s.owed}</Link>
                  <span className={styles.figure}>{f.money(o.cents, o.currency)}</span>
                </li>
              ))
            )}
            {today.money.overdue.map((o) => (
              <li key={`overdue-${o.currency}`} data-kind="overdue">
                <Link href="/invoices?show=overdue">{s.overdue}</Link>
                <span className={styles.figure}>
                  <StatusBadge tone="problem" label={f.money(o.cents, o.currency)} />
                </span>
              </li>
            ))}
            <li data-kind="drafts">
              <Link href="/invoices?show=drafts">{s.drafts}</Link>
              <span className={styles.figure}>{today.money.drafts}</span>
            </li>
            <li data-kind="not-invoiced">
              {/* Complete jobs: the ones counted here are among them. */}
              <Link href="/jobs?status=complete">{s.notInvoiced}</Link>
              <span className={styles.figure}>
                {s.jobsCount(today.money.completeJobsNotInvoiced)}
              </span>
            </li>
          </ul>
        </Card>
      </div>
    </>
  );
}
