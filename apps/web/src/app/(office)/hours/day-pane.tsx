"use client";

// The second column of Hours in a wide window, where a day opens (day-panel.tsx): with none
// open, the days that ask for a look, one row each, by the panel's own order. The same answer
// as the table, so a filter narrows both. Its ground and its title stand from the page's first
// draw, so a day the address opens takes a place that is already there; in a window without
// the room it is not drawn (day-pane.module.css).
import { asksForLook, dayIn } from "@trader/api/contract";
import { useId, useRef } from "react";

import { useStrings } from "../../i18n";
import { Bars } from "../../loading-rows";
import { useInstant } from "../../now";
import { useListTop } from "../../side-panel";
import { FlagWords } from "../../status-badge";
import { usePane } from "../../use-wide";
import styles from "./day-pane.module.css";
import {
  askingDays,
  dayKey,
  daysSentLater,
  isWeek,
  stillOpen,
  type Hours,
  type Range,
} from "./hours-view";

export function DayPane({
  answer,
  range,
  covered,
  onOpen,
}: {
  // Undefined until it is read.
  answer: Hours | undefined;
  range: Range;
  // A day is open in its place.
  covered: boolean;
  onOpen: (workerId: string, day: string) => void;
}) {
  const { t, f } = useStrings();
  const { at } = useInstant();
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useListTop(ref, usePane());
  const asking = answer === undefined ? [] : askingDays(answer);
  const later = answer === undefined ? 0 : daysSentLater(answer);
  const dayOf = isWeek(range) ? f.weekColumn : f.weekDay;
  return (
    <div ref={ref} className={styles.pane}>
      {!covered && (
        <section aria-labelledby={titleId}>
          <div className={styles.head}>
            <h2 id={titleId} className="title">
              {t.week.asksForLook}
            </h2>
            <p className="secondary">
              {answer === undefined
                ? "\u00a0"
                : t.week.askingDays(asking.length, f.range(range.from, range.to, false))}
            </p>
          </div>
          {answer === undefined ? (
            [0, 1, 2].map((row) => <Bars key={row} />)
          ) : asking.length === 0 ? (
            // Whose clock was left open is said over the table, with a flag of its own.
            <p className={`body ${styles.none}`}>
              {stillOpen(answer, dayIn(new Date(at), answer.timezone)).left.length > 0
                ? t.week.nothingElseFlagged
                : t.week.emptyFlagged}
            </p>
          ) : (
            <ul>
              {asking.map(({ worker, day }) => (
                <li key={dayKey(worker.id, day.workDate)}>
                  <button
                    type="button"
                    data-opens={`list-${dayKey(worker.id, day.workDate)}`}
                    onClick={() => onOpen(worker.id, day.workDate)}
                  >
                    <span className="body-strong">{worker.name}</span>
                    <span className="secondary">{dayOf(day.workDate)}</span>
                    <span className={styles.flags}>
                      <FlagWords
                        flags={day.flags.filter(asksForLook)}
                        lead={day.openSessions > 0 ? t.stillOpen : undefined}
                      />
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {later > 0 && (
            <p className={`secondary ${styles.foot}`}>{t.week.sentLaterOnly(later)}</p>
          )}
        </section>
      )}
    </div>
  );
}
