"use client";

// The header's one row, and what gives way in it when it is short of room (header-view.ts).
// From 768 px up the row is measured as it stands: each fold is put on it in turn, and the
// first under which nothing runs into its side padding stays, so the row ends where the page
// under it does. It is measured again when the window changes width, when the tabs do (a
// reader's own letter spacing), when the fonts arrive, and when what the row holds changes
// (the person's name arriving, the other language).
// Below 768 the row is the narrow one (the menu, the logo, the search's icon, the first
// name) and nothing is measured.
//
// Until the page is the browser's nothing is measured: the company's and the person's
// names shorten with an ellipsis instead, and the row clips what it cannot hold, so the
// page never scrolls sideways (header.module.css).
import { type ReactNode, useLayoutEffect, useRef } from "react";

import styles from "./header.module.css";
import { FOLDS, foldFor, foldMarks, type Fold } from "./header-view";

function mark(row: HTMLElement, fold: Fold) {
  const marks = foldMarks(fold);
  for (const [name, value] of Object.entries(marks)) {
    if (value === null) row.removeAttribute(`data-${name}`);
    else row.setAttribute(`data-${name}`, value);
  }
}

export function HeaderRow({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const row = ref.current;
    if (row === null) return;
    const wide = window.matchMedia("(min-width: 768px)");
    const fit = () => {
      row.setAttribute("data-fit", "");
      if (!wide.matches) {
        mark(row, FOLDS[0]);
        return;
      }
      const end = (of: Element) => of.getBoundingClientRect().right;
      const edge = end(row) - parseFloat(getComputedStyle(row).paddingRight);
      const chosen = foldFor((fold) => {
        mark(row, fold);
        return [...row.children].every((held) => end(held) <= edge + 0.5);
      });
      mark(row, chosen);
    };
    fit();
    const resized = new ResizeObserver(fit);
    resized.observe(row);
    // The tabs alone of what the row holds: no fold changes their width.
    const tabs = row.querySelector("nav");
    if (tabs !== null) resized.observe(tabs);
    const changed = new MutationObserver(fit);
    changed.observe(row, { childList: true, subtree: true, characterData: true });
    let gone = false;
    void document.fonts?.ready.then(() => {
      if (!gone) fit();
    });
    return () => {
      gone = true;
      resized.disconnect();
      changed.disconnect();
    };
  }, []);
  return (
    <div ref={ref} className={styles.row}>
      {children}
    </div>
  );
}
