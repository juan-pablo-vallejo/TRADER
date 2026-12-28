"use client";

// The second column of Hours in a wide window, where a day opens (day-panel.tsx): with none
// open, the days that ask for a look, one row each, by the panel's own order. The same answer
// as the table, so a filter narrows both. Its ground stands from the page's first draw, so a
// day the address opens takes a place that is already there; in a window without the room it
// is not drawn (day-pane.module.css).
import { asksForLook } from "@trader/api/contract";
import { useId, useRef } from "react";

import { useStrings } from "../../i18n";
import { useListTop } from "../../side-panel";
import { FlagWords } from "../../status-badge";
import { usePane } from "../../use-wide";
import styles from "./day-pane.module.css";
import {
  askingDays,
  dayKey,
  daysSentLater,
  isWeek,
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
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useListTop(ref, usePane());
  const asking = answer === undefined ? [] : askingDays(answer);
  const later = answer === undefined ? 0 : daysSentLater(answer);
  const dayOf = isWeek(range) ? f.weekColumn : f.weekDay;
  return (
    <div ref={ref} className={styles.pane}>
      {!covered && answer !== undefined && (
        <section aria-labelledby={titleId}>
          <div className={styles.head}>
            <h2 id={titleId} className="title">
              {t.week.asksForLook}
            </h2>
            <p className="secondary">
              {t.week.askingDays(asking.length, f.range(range.from, range.to, false))}
            </p>
          </div>
          {asking.length === 0 ? (
            <p className={`body ${styles.none}`}>{t.week.emptyFlagged}</p>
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
