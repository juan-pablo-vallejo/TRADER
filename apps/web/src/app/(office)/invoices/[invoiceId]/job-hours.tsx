"use client";

// The hours recorded on a draft's job, by day: the last days, and all of them when asked for.
// A day's hours can be copied into a new line's quantity; its price field arrives empty, and
// no price is ever suggested. A day billed already says where, and can still be copied; a day
// somebody is still on the clock for says so.
import { useQuery } from "@tanstack/react-query";
import { useRef } from "react";

import controls from "../../../controls.module.css";
import { Failure } from "../../../failure";
import { formatters, hours } from "../../../format";
import { useStrings } from "../../../i18n";
import { en } from "../../../i18n/en";
import { LoadingRows } from "../../../loading-rows";
import { ToneIcon } from "../../../status-badge";
import { useTRPC } from "../../../trpc";
import { billedOn, daysShown, recordedOn, type DraftLine } from "../invoices-view";
import styles from "./invoice.module.css";

// An invoice's own words, English whatever the office's language, as the customer reads
// them: a line of hours copied in, and the day it names.
const onInvoice = formatters("en", en);
const laborLine = (day: string) => `Labor, ${day}`;
// A no-break space, which holds a day together on screen.
const HELD = String.fromCharCode(0xa0);
const copyOf = (workDate: string) => `copy-${workDate}`;

export function JobHours({
  invoiceId,
  lines,
  signInHref,
  deleting,
  all,
  onAll,
  onAdd,
}: {
  invoiceId: string;
  // The draft's lines as they are on screen: a day copied into one says so.
  lines: readonly DraftLine[];
  signInHref: string;
  // Whether the draft's deletion is sent: nothing more of it is read then.
  deleting: boolean;
  // Whether every day is shown: the page's own state, for the list has two places in it.
  all: boolean;
  onAll: () => void;
  onAdd: (line: Partial<DraftLine>) => void;
}) {
  const { t, f } = useStrings();
  const s = t.invoices;
  const trpc = useTRPC();
  const heading = useRef<HTMLHeadingElement>(null);
  const offers = useQuery(
    trpc.invoice.suggest.queryOptions({ invoiceId }, { enabled: !deleting }),
  );
  const labor = offers.data?.labor ?? [];
  const shown = daysShown(labor, all);
  const recorded = recordedOn(labor);
  // The button that shows the rest is gone then: the focus to the first day it brought.
  const showAll = () => {
    const first = daysShown(labor, true).find(
      (l) => l.hundredths > 0 && !shown.includes(l),
    );
    onAll();
    requestAnimationFrame(() =>
      (first === undefined
        ? heading.current
        : document.getElementById(copyOf(first.workDate))
      )?.focus(),
    );
  };
  return (
    <section aria-label={s.draw} className={styles.jobHours}>
      <h2 ref={heading} tabIndex={-1} className="heading">
        {s.draw}
      </h2>
      {recorded !== null && (
        <p className={`secondary ${styles.quiet}`}>
          {s.recordedOn(
            hours(recorded.hundredths),
            recorded.days,
            f.days(recorded.from, recorded.to),
          )}
        </p>
      )}
      <p className={`secondary ${styles.quiet}`}>{s.drawExplain}</p>
      {offers.isPending ? (
        <LoadingRows rows={3} />
      ) : offers.data === undefined ? (
        <Failure
          error={offers.error}
          signInHref={signInHref}
          onRetry={() => void offers.refetch()}
        />
      ) : labor.length === 0 ? (
        <p className="body">{s.nothingToDraw}</p>
      ) : (
        <div className={styles.days}>
          <ul>
            {shown.map((l) => {
              // The line goes on the customer's invoice, which is in English whatever the
              // office's language (CLAUDE.md, rule 5).
              const label = laborLine(onInvoice.weekDay(l.workDate));
              const marks = `marks-${l.workDate}`;
              return (
                <li key={l.workDate}>
                  <div>
                    <p className="body">{label}</p>
                    <div id={marks} className="secondary">
                      {billedOn(l, lines, s).map((place) => (
                        <p key={place} className={styles.mark}>
                          <ToneIcon tone="neutral" />
                          {place}
                        </p>
                      ))}
                      {l.onTheClock > 0 && (
                        <p className={`${styles.mark} ${styles.clock}`}>
                          <ToneIcon tone="active" />
                          {s.stillOnTheClock(l.onTheClock)}
                        </p>
                      )}
                    </div>
                  </div>
                  {l.hundredths > 0 && (
                    <span className="body">{s.hoursOf(l.quantity)}</span>
                  )}
                  {/* Nothing to copy from a day whose only time is still running. */}
                  {l.hundredths > 0 && (
                    <button
                      id={copyOf(l.workDate)}
                      type="button"
                      className={controls.textAction}
                      aria-describedby={marks}
                      onClick={() =>
                        onAdd({
                          // As a typed line is stored: with plain spaces.
                          description: label.replaceAll(HELD, " "),
                          quantity: l.quantity,
                          unit: "h",
                          workDate: l.workDate,
                        })
                      }
                    >
                      {s.add}
                      <span className="visually-hidden">{`: ${label}`}</span>
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
          {shown.length < labor.length && (
            <button type="button" className={controls.textAction} onClick={showAll}>
              {s.showDays(labor.length)}
            </button>
          )}
        </div>
      )}
    </section>
  );
}
