"use client";

// The parts of the privacy policy and the terms, each a link to its heading. Beside the
// text the list stays in view and marks the part being read, by a bar and its weight for the
// eye and by `aria-current` for a screen reader; folded over the text it is a closed line
// that opens, and closes again on a part chosen. Plain links: without the script both still
// lead there.
import { useEffect, useRef, useState } from "react";

import styles from "./legal.module.css";

export type Part = { id: string; heading: string };

// The part being read: the last whose heading has reached the upper quarter of the window.
// The one just chosen stays the one while its heading stands there, though a short part's
// next heading does too. At the page's end the last parts are too short to get there: the
// one just chosen, if it is in view, else the last.
function reading(parts: readonly Part[]): string | undefined {
  const root = document.documentElement;
  const headings = parts.flatMap(({ id }) => {
    const heading = document.getElementById(id);
    return heading === null ? [] : [{ id, top: heading.getBoundingClientRect().top }];
  });
  const line = window.innerHeight / 4;
  const atEnd =
    window.scrollY > 0 && window.scrollY + window.innerHeight >= root.scrollHeight - 1;
  const chosen = headings.find(({ id }) => `#${id}` === window.location.hash);
  if (chosen !== undefined && chosen.top >= 0 && (atEnd || chosen.top <= line)) {
    return chosen.id;
  }
  if (atEnd) return headings.at(-1)?.id;
  return (headings.filter(({ top }) => top <= line).at(-1) ?? headings[0])?.id;
}

export function LegalContents({
  title,
  parts,
  folded = false,
}: {
  title: string;
  parts: readonly Part[];
  folded?: boolean;
}) {
  const [current, setCurrent] = useState(parts[0]?.id);
  const fold = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    if (folded) return;
    let asked = 0;
    const look = () => {
      window.cancelAnimationFrame(asked);
      asked = window.requestAnimationFrame(() => setCurrent(reading(parts)));
    };
    look();
    window.addEventListener("scroll", look, { passive: true });
    window.addEventListener("resize", look);
    // Chosen where the page has no further to scroll.
    window.addEventListener("hashchange", look);
    return () => {
      window.cancelAnimationFrame(asked);
      window.removeEventListener("scroll", look);
      window.removeEventListener("resize", look);
      window.removeEventListener("hashchange", look);
    };
  }, [folded, parts]);

  const list = (
    <ul>
      {parts.map(({ id, heading }) => (
        <li key={id}>
          <a
            href={`#${id}`}
            aria-current={!folded && id === current ? "location" : undefined}
            onClick={() => {
              if (fold.current !== null) fold.current.open = false;
            }}
          >
            {heading}
          </a>
        </li>
      ))}
    </ul>
  );
  if (folded) {
    return (
      <details ref={fold} className={styles.folded}>
        <summary>{title}</summary>
        <nav aria-label={title}>{list}</nav>
      </details>
    );
  }
  return (
    <nav className={styles.parts} aria-label={title}>
      <p aria-hidden="true">{title}</p>
      {list}
    </nav>
  );
}
