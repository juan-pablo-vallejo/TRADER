"use client";

// A record's page leads back to its list as it was left: a job's to Jobs, an invoice's to
// Invoices. Each list keeps its address here, its filter in it; and where it is the page just
// before in the browser's history, the link is a Back, which returns its scroll too. The
// record that was read is told to the list, whose row takes the focus where nothing else has
// it.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";

import controls from "../controls.module.css";
import { asks, browserNavigation } from "../leave-guard";

type List = "/jobs" | "/invoices";
const kept: Record<List, { address: string; seen: string | null }> = {
  "/jobs": { address: "/jobs", seen: null },
  "/invoices": { address: "/invoices", seen: null },
};

export function keepList(list: List, query: string): void {
  kept[list].address = `${list}${query}`;
}

// The list is drawn: the focus to the row of the record last read, once. Two frames later,
// when the router has done with the page it leaves.
export function takeSeen(list: List): void {
  const id = kept[list].seen;
  kept[list].seen = null;
  if (id === null) return;
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      if (document.activeElement !== document.body) return;
      document.querySelector<HTMLElement>(`tr[data-row="${id}"] a[href]`)?.focus();
    }),
  );
}

export function BackTo({
  list,
  name,
  record,
}: {
  list: List;
  // The list's name, as the menu has it.
  name: string;
  record: string;
}) {
  const router = useRouter();
  useEffect(() => {
    kept[list].seen = record;
  }, [list, record]);
  return (
    <Link
      className={controls.backLink}
      href={kept[list].address}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        // Left with something not saved: the link has asked already, and a Back would ask
        // again.
        if (asks(e.currentTarget.href, window.location.href)) return;
        const navigation = browserNavigation();
        const at = navigation?.currentEntry?.index ?? 0;
        const before = navigation?.entries?.()[at - 1]?.url;
        if (typeof before !== "string" || new URL(before).pathname !== list) return;
        e.preventDefault();
        router.back();
      }}
    >
      <svg width={8} height={12} viewBox="0 0 8 12" aria-hidden="true" focusable="false">
        <path
          d="M6.5 1.5 2 6l4.5 4.5"
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
        />
      </svg>
      {name}
    </Link>
  );
}
