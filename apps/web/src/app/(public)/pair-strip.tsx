"use client";

// One job twice, before and finished. On a phone the two halves are one strip that a swipe,
// a sideways scroll or the arrow keys move along, snapping by CSS; under it a button says
// what a press shows: the finished half while the first is showing, the first while the
// finished one is. A press moves the strip alone, never the page, and leaves the address and
// the browser's history as they were; the focus stays on the button. The strip takes a Tab
// stop only while it scrolls (a phone): from 768 both halves stand side by side, nothing
// moves, and the button is not drawn (home.module.css).
import { useEffect, useRef, useState, type ReactNode } from "react";

import { useStrings } from "../i18n";
import styles from "./home.module.css";

export function PairStrip({
  job,
  before,
  after,
}: {
  job: string;
  before: ReactNode;
  after: ReactNode;
}) {
  const { t } = useStrings();
  const strip = useRef<HTMLDivElement>(null);
  // Whether the finished half is the one in view, and whether the strip scrolls at all.
  const [finished, setFinished] = useState(false);
  const [scrolls, setScrolls] = useState(false);

  useEffect(() => {
    const element = strip.current;
    if (element === null) return;
    const measure = () => {
      const room = element.scrollWidth - element.clientWidth;
      setScrolls(room > 1);
      setFinished(room > 1 && element.scrollLeft > room / 2);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    element.addEventListener("scroll", measure, { passive: true });
    return () => {
      observer.disconnect();
      element.removeEventListener("scroll", measure);
    };
  }, []);

  // No `behavior`: the strip's own `scroll-behavior` decides, smooth unless the person
  // asked for reduced motion (theme.css).
  const show = () => {
    const element = strip.current;
    if (element === null) return;
    element.scrollTo({ left: finished ? 0 : element.scrollWidth });
  };

  return (
    <>
      <div
        ref={strip}
        className={styles.strip}
        role="group"
        aria-label={job}
        {...(scrolls && { tabIndex: 0 })}
      >
        <div className={styles.half}>
          {before}
          <span className={styles.tagBefore}>{t.home.before}</span>
        </div>
        <div className={styles.half}>
          {after}
          <span className={styles.tagAfter}>{t.home.after}</span>
        </div>
      </div>
      <figcaption className={styles.pairCaption}>
        <span>{job}</span>
        <button type="button" className={styles.swipe} onClick={show}>
          {finished ? t.home.seeBefore : t.home.seeFinished}
        </button>
      </figcaption>
    </>
  );
}
