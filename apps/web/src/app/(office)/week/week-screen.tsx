"use client";

// A worker's Week, read only, from their own pull (`sync.pull`), as their phone's Week reads:
// their shifts from today on, by day, today first; then their hours by day, newest first,
// each session with its times, its length and its flags, in words (worker-view.ts). Nothing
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
import { flagTone, hoursByDay, shiftDays } from "./worker-view";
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
    </>
  );
}

function Shown({ data, now }: { data: PullOutput; now: number }) {
  const { t, f } = useStrings();
  const s = t.worker;
  const zone = data.company.timezone;
  const today = dayIn(new Date(now), zone);
  const days = shiftDays(data, today);
  const hours = hoursByDay(data, now);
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
          days.map(({ day, shifts }) => (
            <div key={day}>
              <h3 className={`label ${styles.day}`}>
                {day === today ? `${s.today} · ` : ""}
                {f.weekDay(day)}
              </h3>
              <ul className={styles.list}>
                {shifts.map((shift) => (
                  <li key={shift.id}>
                    <span className={`${styles.grow} ${styles.stack}`}>
                      <span className="body-strong">{shift.job.name}</span>
                      {shift.job.address !== null && (
                        <span className="secondary">{shift.job.address}</span>
                      )}
                    </span>
                    <span className={`body ${styles.figures}`}>
                      {f.span(shift.start, shift.end)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ))
        )}
      </section>

      <section className={styles.part} aria-labelledby="week-hours">
        <h2 id="week-hours" className="heading">
          {s.hours}
        </h2>
        {hours.length === 0 ? (
          <p className="body">{s.noHours}</p>
        ) : (
          hours.map(({ day, workedMs, sessions }) => (
            <div key={day}>
              <h3 className={styles.day}>
                <span className={`label ${styles.grow}`}>{f.weekDay(day)}</span>
                <span className={`secondary ${styles.figures}`}>
                  {s.dayTotal(f.duration(workedMs))}
                </span>
              </h3>
              <ul className={styles.list}>
                {[...sessions].reverse().map(({ session, flags }) => (
                  <li key={session.rootEventId}>
                    <span className={`body ${styles.grow}`}>
                      {jobName.get(session.jobId) ?? "—"}
                    </span>
                    <span className={`secondary ${styles.figures}`}>
                      {/* Clock-in to clock-out, as a shift's times are written. */}
                      {session.endedAt === null
                        ? `${f.clock(session.startedAt, zone)}–${s.stillOpen}`
                        : f.stretch(session.startedAt, session.endedAt, zone)}
                    </span>
                    <span className={`body-strong ${styles.figures}`}>
                      {f.duration(session.workedMs)}
                    </span>
                    {flags.length > 0 && (
                      <ul className={styles.flags}>
                        {flags.map((flag) => (
                          <li
                            key={flag}
                            className={`secondary ${styles[flagTone(flag)]}`}
                          >
                            <ToneIcon tone={flagTone(flag)} />
                            {s.flags[flag]}
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))
        )}
      </section>
    </>
  );
}
