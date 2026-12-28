"use client";

// A worker's Today, read only, from their own pull (`sync.pull`), as their phone shows it:
// on the band whether they are on the clock or on a break, said once and only then, and the
// hours worked today; then the job of the clock or of today's shift on a card, with since
// when, the shift's hours, its address and the office's notes; under it the office's
// WhatsApp, and where the clock is, the phone, with the way to it in the same sentence.
// Nothing here writes: no clock, no correction. It is read again each minute.
import { dayIn, whatsAppLink } from "@trader/api/contract";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";

import { AskOffice } from "../../ask-office";
import { blocking, Failure, RefreshFailed } from "../../failure";
import { useStrings } from "../../i18n";
import { LoadingRows } from "../../loading-rows";
import { PageHeader } from "../../page-header";
import { PULL_INPUT } from "../../pull-input";
import { StatusBadge, ToneIcon } from "../../status-badge";
import { useTRPC } from "../../trpc";
import controls from "../../controls.module.css";
import { useNow } from "../week/use-now";
import { todayOf, type WorkerToday as Today } from "../week/worker-view";
import styles from "../week/worker.module.css";

const REFRESH_MS = 60_000;

export function WorkerToday() {
  const { t, f } = useStrings();
  const trpc = useTRPC();
  const read = useQuery(
    trpc.sync.pull.queryOptions(PULL_INPUT, { refetchInterval: REFRESH_MS }),
  );
  const now = useNow(read.data?.serverNow.getTime());
  const today =
    read.data === undefined || now === undefined ? undefined : todayOf(read.data, now);
  const failed = blocking([read]) !== undefined;
  return (
    <>
      <PageHeader
        title={t.nav.today}
        badge={
          today?.clock.status === "working" ? (
            <StatusBadge tone="active" label={t.worker.onTheClock} />
          ) : today?.clock.status === "paused" ? (
            <StatusBadge tone="neutral" label={t.worker.onBreak} />
          ) : undefined
        }
        factPending={failed}
        factFailed={failed}
        fact={
          failed
            ? undefined
            : {
                label: t.worker.workedToday,
                value: today === undefined ? "" : f.duration(today.workedMs),
                awaited: today === undefined,
              }
        }
      />
      <div className={styles.column}>
        {read.isPending ? (
          <LoadingRows rows={4} />
        ) : failed || read.data === undefined || today === undefined ? (
          <Failure error={read.error} onRetry={() => void read.refetch()} />
        ) : (
          <>
            <RefreshFailed reads={[read]} />
            <Shown
              today={today}
              zone={read.data.company.timezone}
              officePhone={read.data.company.phone}
            />
          </>
        )}
      </div>
    </>
  );
}

function Shown({
  today,
  zone,
  officePhone,
}: {
  today: Today;
  zone: string;
  officePhone: string | null;
}) {
  const { t, f } = useStrings();
  const s = t.worker;
  const { clock, card, line } = today;
  const jobName = card?.job.name ?? "";
  const chat = whatsAppLink(officePhone);
  // When the clock began, with its day where that was an earlier one, and the shift's hours:
  // the two lines under the job's name.
  const began =
    clock.status === "off"
      ? null
      : (clock.status === "paused" ? s.onClockSince : s.since)(
          f.clock(clock.since, zone),
          today.earlier ? f.weekDay(dayIn(clock.since, zone)) : null,
        );
  const shift = card?.shift ?? null;
  const planned = shift === null ? null : s.shiftHours(f.span(shift.start, shift.end));
  return (
    <>
      {today.earlier && clock.status !== "off" && (
        <div className={`${controls.asks} ${styles.earlier}`} role="note">
          <ToneIcon tone="attention" size={16} />
          <p className="body">
            {s.earlier(jobName, f.weekDay(dayIn(clock.since, zone)))}
          </p>
        </div>
      )}

      {clock.status === "off" && (
        <p className={`body ${styles.state}`}>
          {s.off}
          {line !== null &&
            ` ${
              line.kind === "later"
                ? s.nextShift(jobName, f.wall(line.start))
                : line.kind === "over"
                  ? s.noMoreShifts
                  : s.noShift
            }`}
        </p>
      )}

      {card !== null && (
        <section
          className={`${controls.card} ${styles.job}`}
          aria-labelledby="worker-job"
        >
          <h2 id="worker-job" className="heading">
            {card.job.name}
          </h2>
          <p className={styles.when}>
            {began !== null && <span>{began}</span>}
            {began !== null && planned !== null && (
              <span className={styles.dot}> · </span>
            )}
            {planned !== null && <span>{planned}</span>}
          </p>
          <dl className={styles.facts}>
            <div>
              <dt className="secondary">{s.address}</dt>
              <dd className="body">{card.job.address ?? s.noAddress}</dd>
            </div>
            <div>
              <dt className="secondary">{s.notes}</dt>
              <dd className="body">{card.job.notes ?? s.noNotes}</dd>
            </div>
          </dl>
        </section>
      )}

      {chat !== null && (
        <div className={styles.message}>
          <p className="secondary">{s.message}</p>
          <AskOffice href={chat} label={s.messageOffice} className={controls.secondary} />
        </div>
      )}
      <p className={`secondary ${styles.phone}`}>
        {s.onPhone} <Link href="/get">{t.getApp}</Link>
      </p>
    </>
  );
}
