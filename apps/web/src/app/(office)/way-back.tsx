"use client";

// A record's page leads back to its list as it was left: a job's to Jobs, an invoice's to
// Invoices. Each list keeps its address here, its filter in it; and where it is the page just
// before in the browser's history, the link is a Back, which returns its scroll too. The
// record that was read is told to the list, whose row takes the focus where nothing else has
// it.
//
// Whatever page a link led from, a Back to it gives that link the focus again (BackToLink).
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";

import { BackMark } from "../arrow";
import { isShown } from "../beside";
import controls from "../controls.module.css";
import { asks, browserNavigation, linkOf, otherPage } from "../leave-guard";
import { leaveBy, leftBy } from "../panel-step";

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

// The link that led to another page, a customer's name in a row of Jobs, is noted in the entry
// of the browser's history that it leaves; and the page come back to gives it the focus, as a
// browser that had kept the page would. It is known by its address, and by its row where one
// name stands in several. For the office's shell.
export function BackToLink() {
  const path = usePathname();
  useEffect(() => {
    const pressed = (e: MouseEvent) => {
      const link = linkOf(e);
      if (link === null || link.closest("main") === null) return;
      if (!otherPage(link.href, window.location.href)) return;
      leaveBy({
        href: link.getAttribute("href")!,
        row: link.closest<HTMLElement>("tr[data-row]")?.dataset.row,
      });
    };
    // On the window, before a question about what is not saved stops the press (leave-guard.ts).
    window.addEventListener("click", pressed, true);
    return () => window.removeEventListener("click", pressed, true);
  }, []);
  useEffect(() => {
    const left = leftBy();
    const page = document.querySelector("main");
    if (left === undefined || page === null) return;
    const row = left.row === undefined ? "" : `tr[data-row="${CSS.escape(left.row)}"] `;
    const named = `${row}a[href="${CSS.escape(left.href)}"]`;
    // Two frames after the page was drawn, and after each part of it that comes later: what
    // the page itself gives the focus to has it by then (side-panel.tsx).
    let frame = 0;
    const soon = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        frame = requestAnimationFrame(() => {
          const link = [...page.querySelectorAll(named)].find(isShown);
          if (link === undefined) return;
          over();
          link.focus();
        });
      });
    };
    const drawn = new MutationObserver(soon);
    const stop = () => {
      cancelAnimationFrame(frame);
      drawn.disconnect();
      window.removeEventListener("keydown", over, true);
      window.removeEventListener("pointerdown", over, true);
    };
    // Given, or the person went on first.
    const over = () => {
      stop();
      leaveBy();
    };
    drawn.observe(page, { childList: true, subtree: true });
    window.addEventListener("keydown", over, true);
    window.addEventListener("pointerdown", over, true);
    soon();
    return stop;
  }, [path]);
  return null;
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
      <BackMark />
      {name}
    </Link>
  );
}
