"use client";

// A worker's Week, read only, from their own pull (`sync.pull`), as their phone's Week reads:
// their shifts from today on, by day, today first, in one card; then their hours by calendar
// week, newest first, each week a card under its dates and its sum, and each day in it with
// its hours, its jobs, their times and their flags, in words (worker-view.ts). A day with one
// entry says its hours once; with more, each has its own and the day their sum. Nothing
// scheduled says so and who to ask. Nothing here writes.
import { dayIn } from "@trader/api/contract";
import { useQuery } from "@tanstack/react-query";

import { blocking, Failure, RefreshFailed } from "../../failure";
import { useStrings } from "../../i18n";
import { LoadingRows } from "../../loading-rows";
import { PageHeader } from "../../page-header";
import { PULL_INPUT } from "../../pull-input";
import { ToneIcon } from "../../status-badge";
import { useTRPC } from "../../trpc";
import { useNow } from "./use-now";
import { flagTone, hoursByWeek, shiftDays } from "./worker-view";
import styles from "./worker.module.css";

import type { PullOutput } from "@trader/api/contract";

const REFRESH_MS = 60_000;

export function WeekScreen({ signInHref }: { signInHref: string }) {
  const { t } = useStrings();
  const trpc = useTRPC();
  const read = useQuery(
    trpc.sync.pull.queryOptions(PULL_INPUT, { refetchInterval: REFRESH_MS }),
  );
  const now = useNow(read.data?.serverNow.getTime());
  return (
    <>
      <PageHeader title={t.worker.weekTitle} />
      <div className={styles.column}>
        {read.isPending ? (
          <LoadingRows />
        ) : blocking([read]) !== undefined ||
          read.data === undefined ||
          now === undefined ? (
          <Failure
            error={read.error}
            signInHref={signInHref}
            onRetry={() => void read.refetch()}
          />
        ) : (
          <>
            <RefreshFailed reads={[read]} />
            <Shown data={read.data} now={now} />
          </>
        )}
      </div>
    </>
  );
}

function Shown({ data, now }: { data: PullOutput; now: number }) {
  const { t, f } = useStrings();
  const s = t.worker;
  const zone = data.company.timezone;
  const today = dayIn(new Date(now), zone);
  const days = shiftDays(data, today);
  const weeks = hoursByWeek(data, now);
  const jobName = new Map<string, string>([
    ...data.shifts.map((x) => [x.job.id, x.job.name] as const),
    ...data.jobs.map((j) => [j.id, j.name] as const),
  ]);
  return (
    <>
      <section className={styles.part} aria-labelledby="week-shifts">
        <h2 id="week-shifts" className="heading">
          {s.shifts}
        </h2>
        {days.length === 0 ? (
          <p className="body">{s.nothingScheduled}</p>
        ) : (
          <ul className={styles.list}>
            {days.map(({ day, shifts }) => (
              <li key={day} className={styles.row}>
                <h3 className={`body-strong ${styles.day}`}>
                  {day === today && (
                    <>
                      <span>{s.today}</span>
                      <span className={styles.dot}> · </span>
                    </>
                  )}
                  <span>{f.weekDay(day)}</span>
                </h3>
                <ul className={styles.entries}>
                  {shifts.map((shift) => (
                    <li key={shift.id}>
                      <p className="body">{shift.job.name}</p>
                      <p className={`body ${styles.figures} ${styles.end}`}>
                        {f.span(shift.start, shift.end)}
                      </p>
                      {shift.job.address !== null && (
                        <p className={`secondary ${styles.quiet}`}>{shift.job.address}</p>
                      )}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className={styles.part} aria-labelledby="week-hours">
        <h2 id="week-hours" className="heading">
          {s.hours}
        </h2>
        {weeks.length === 0 && <p className="body">{s.noHours}</p>}
        {weeks.map((week) => (
          <div key={week.to} className={styles.week}>
            <div className={styles.apart}>
              <h3 className="body-strong">{f.range(week.from, week.to, false)}</h3>
              {week.workedMs === null ? (
                <p className={`secondary ${styles.quiet}`}>{s.partOfWeek}</p>
              ) : (
                <p className={`body-strong ${styles.figures}`}>
                  {f.duration(week.workedMs)}
                </p>
              )}
            </div>
            <ul className={styles.list}>
              {week.days.map(({ day, workedMs, sessions }) => {
                const several = sessions.length > 1;
                return (
                  <li key={day} className={styles.row}>
                    <div className={styles.line}>
                      <h4 className="body-strong">{f.weekDay(day)}</h4>
                      <p className={`body-strong ${styles.figures} ${styles.end}`}>
                        {several
                          ? s.dayTotal(f.duration(workedMs))
                          : f.duration(workedMs)}
                      </p>
                    </div>
                    <ul className={styles.entries}>
                      {[...sessions].reverse().map(({ session, flags }) => (
                        <li key={session.rootEventId}>
                          <p className="body">{jobName.get(session.jobId) ?? "—"}</p>
                          <div className={styles.line}>
                            <p className={`secondary ${styles.quiet} ${styles.figures}`}>
                              {/* Clock-in to clock-out, as a shift's times are written. */}
                              {session.endedAt === null
                                ? `${f.clock(session.startedAt, zone)}–${s.stillOpen}`
                                : f.stretch(session.startedAt, session.endedAt, zone)}
                            </p>
                            {several && (
                              <p
                                className={`secondary ${styles.figures} ${styles.under}`}
                              >
                                {f.duration(session.workedMs)}
                              </p>
                            )}
                          </div>
                          {flags.length > 0 && (
                            <ul className={styles.flags}>
                              {flags.map((flag) => (
                                <li
                                  key={flag}
                                  className={`secondary ${styles[flagTone(flag)]}`}
                                >
                                  <ToneIcon tone={flagTone(flag)} />
                                  <span>{s.flags[flag]}</span>
                                </li>
                              ))}
                            </ul>
                          )}
                        </li>
                      ))}
                    </ul>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </section>
    </>
  );
}
