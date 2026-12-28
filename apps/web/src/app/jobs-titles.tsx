"use client";

// Jobs and Customers are two lists of one place: a job belongs to a customer, and the menu
// names the place once. In the band both titles stand side by side, the open one as the
// page's heading and the other as a link to its own address, so a reload or a pasted link
// opens the same one. After a move between the two the focus is on the new heading.
import Link from "next/link";
import { useEffect, useRef } from "react";

import controls from "./controls.module.css";
import { useStrings } from "./i18n";

const LISTS = ["jobs", "customers"] as const;

// The link between the two was followed: the page it leads to takes the focus.
let followed = false;

export function JobsTitles({ on }: { on: (typeof LISTS)[number] }) {
  const { t } = useStrings();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!followed) return;
    followed = false;
    heading.current?.focus({ preventScroll: true });
  }, []);
  return (
    <nav className={controls.titles} aria-label={t.jobsTabs}>
      {LISTS.map((list) =>
        list === on ? (
          <h1
            key={list}
            ref={heading}
            tabIndex={-1}
            aria-current="page"
            className={controls.bandTitle}
          >
            {t.nav[list]}
          </h1>
        ) : (
          <Link
            key={list}
            href={`/${list}`}
            className={controls.bandTitle}
            onClick={(e) => {
              followed = !(e.metaKey || e.ctrlKey || e.shiftKey || e.altKey);
            }}
          >
            {t.nav[list]}
          </Link>
        ),
      )}
    </nav>
  );
}
