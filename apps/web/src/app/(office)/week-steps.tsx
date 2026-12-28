"use client";

// The dates a screen shows and the way to others, in its band beside its title: Hours' range
// and Schedule's week.
import type { Ref } from "react";

import { Arrow } from "../arrow";
import controls from "../controls.module.css";
import { useStrings } from "../i18n";
import styles from "./week-steps.module.css";

export function WeekSteps({
  label,
  range,
  today,
  onBefore,
  onAfter,
  onThisWeek,
  isThisWeek,
  thisWeek,
}: {
  // The group's name: the screen's.
  label: string;
  // None while what the address asks for is no range.
  range: { from: string; to: string } | null;
  // The company's day: dates that end in its year leave the year out in a phone's narrow band.
  today: string;
  // None where there is no step that way.
  onBefore: (() => void) | null;
  onAfter: (() => void) | null;
  onThisWeek: () => void;
  // Whether this week is the one shown, which its button says.
  isThisWeek: boolean;
  thisWeek?: Ref<HTMLButtonElement>;
}) {
  const { t, f } = useStrings();
  // Its words may part where the line has no room for a date (week-steps.module.css); a dash
  // keeps to the date before it.
  const dates = (year: boolean) =>
    range === null
      ? ""
      : f.range(range.from, range.to, year).replace(/\u00a0(?!–)/g, " ");
  const said = dates(true);
  const bare = dates(false);
  const short = range?.to.slice(0, 4) === today.slice(0, 4) && said.startsWith(bare);
  const step = `${controls.secondary} ${styles.step}`;
  return (
    <div
      className={`${controls.presets} ${styles.steps}`}
      role="group"
      aria-label={label}
    >
      {onBefore !== null && (
        <button
          type="button"
          className={step}
          aria-label={t.schedule.previousWeek}
          onClick={onBefore}
        >
          <Arrow to="before" />
        </button>
      )}
      {/* On the page before its words change, and said when they do. */}
      <p
        className={`name ${styles.dates} ${range !== null && !short ? styles.dated : ""}`}
        aria-live="polite"
      >
        {range !== null && (
          <span>
            {short ? bare : said}
            {short && <span className={styles.year}>{said.slice(bare.length)}</span>}
          </span>
        )}
      </p>
      {onAfter !== null && (
        <button
          type="button"
          className={step}
          aria-label={t.schedule.nextWeek}
          onClick={onAfter}
        >
          <Arrow to="after" />
        </button>
      )}
      <button
        ref={thisWeek}
        type="button"
        className={step}
        data-word={t.week.thisWeek}
        aria-pressed={isThisWeek}
        onClick={onThisWeek}
      >
        {t.week.thisWeek}
      </button>
    </div>
  );
}
