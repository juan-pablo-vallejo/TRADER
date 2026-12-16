"use client";

// A worker's Today, read only, from their own pull (`sync.pull`), as their phone shows it:
// whether they are on the clock, on which job, since when, on a break or not, and the hours
// worked today on the band; the job of the clock or of today's shift on a card, with its
// address and the office's notes; and where the clock is, the phone: Get the app is this
// screen's main button, and the office's WhatsApp a button beside it. Nothing here writes:
// no clock, no correction. It is read again each minute.
import { dayIn, whatsAppLink } from "@trader/api/contract";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";

import { blocking, Failure, RefreshFailed } from "../../failure";
import { useStrings } from "../../i18n";
import { LoadingRows } from "../../loading-rows";
import { PageHeader } from "../../page-header";
import { PULL_INPUT } from "../../pull-input";
import { StatusBadge, ToneIcon } from "../../status-badge";
import { WhatsAppMark } from "../../whatsapp-mark";
import { useTRPC } from "../../trpc";
import controls from "../../controls.module.css";
import { useNow } from "../week/use-now";
import { todayOf, type WorkerToday as Today } from "../week/worker-view";
import styles from "../week/worker.module.css";

const REFRESH_MS = 60_000;

export function WorkerToday({ signInHref }: { signInHref: string }) {
  const { t, f } = useStrings();
  const trpc = useTRPC();
  const read = useQuery(
    trpc.sync.pull.queryOptions(PULL_INPUT, { refetchInterval: REFRESH_MS }),
  );
  const now = useNow(read.data?.serverNow.getTime());
  const today =
    read.data === undefined || now === undefined ? undefined : todayOf(read.data, now);
  return (
    <>
      <PageHeader
        title={t.nav.today}
        factPending={read.isPending}
        fact={
          today === undefined
            ? undefined
            : { label: t.worker.workedToday, value: f.duration(today.workedMs) }
        }
      />
      {read.isPending ? (
        <LoadingRows rows={4} />
      ) : blocking([read]) !== undefined ||
        read.data === undefined ||
        today === undefined ? (
        <Failure
          error={read.error}
          signInHref={signInHref}
          onRetry={() => void read.refetch()}
        />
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
  const since = clock.status === "off" ? "" : f.clock(clock.since, zone);
  const chat = whatsAppLink(officePhone);
  return (
    <>
      <div className={styles.status}>
        {clock.status === "working" ? (
          <StatusBadge tone="active" label={s.onTheClock} />
        ) : clock.status === "paused" ? (
          <StatusBadge tone="neutral" label={s.onBreak} />
        ) : (
          <StatusBadge tone="neutral" label={s.offTheClock} />
        )}
        <p className="body">
          {clock.status === "working"
            ? s.working(jobName, since)
            : clock.status === "paused"
              ? s.paused(jobName, since)
              : s.off}
        </p>
      </div>

      {today.earlier && clock.status !== "off" && (
        <div className={styles.earlier} role="note">
          <ToneIcon tone="attention" size={16} />
          <p className="body">
            {s.earlier(jobName, f.weekDay(dayIn(clock.since, zone)))}
          </p>
        </div>
      )}

      {card !== null && (
        <section
          className={`${controls.card} ${styles.job}`}
          aria-labelledby="worker-job"
        >
          <h2 id="worker-job" className="heading">
            {card.job.name}
          </h2>
          {card.shift !== null && (
            <p className={`body-strong ${styles.shift}`}>
              {s.shiftHours(f.span(card.shift.start, card.shift.end))}
            </p>
          )}
          <dl className={styles.facts}>
            <dt className="label">{s.address}</dt>
            <dd className={card.job.address === null ? "secondary" : "body"}>
              {card.job.address ?? s.noAddress}
            </dd>
            <dt className="label">{s.notes}</dt>
            <dd className={card.job.notes === null ? "secondary" : "body"}>
              {card.job.notes ?? s.noNotes}
            </dd>
          </dl>
        </section>
      )}

      {line !== null && (
        <p className={`body ${styles.line}`}>
          {line.kind === "later"
            ? s.nextShift(jobName, f.wall(line.start))
            : line.kind === "over"
              ? s.noMoreShifts
              : s.noShift}
        </p>
      )}

      <p className={`body ${styles.phone}`}>{s.onPhone}</p>
      <div className={controls.actions}>
        <Link className={controls.primary} href="/get">
          {t.getApp}
        </Link>
        {chat !== null && (
          <a
            className={controls.secondary}
            href={chat}
            target="_blank"
            rel="noreferrer"
            aria-label={s.messageOffice}
          >
            <WhatsAppMark label={s.messageOffice} height={20} />
          </a>
        )}
      </div>
    </>
  );
}
