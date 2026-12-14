"use client";

// The office navigation: six destinations, a left column when wide and a menu when narrow.
// Today first, then Schedule, Hours, Jobs, Invoices, People, in the order a week is
// worked. Settings is behind the person's name in the header. A worker's menu is Me
// alone: what a screen may do is still the API's answer, and the menu lists none it
// would refuse (use-role.tsx).
//
// A link fetches its screen's list when the pointer or the keyboard reaches it, so the rows
// are usually there before the click lands (providers.tsx keeps them fresh for 30 s).
import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRef, useState, type KeyboardEvent } from "react";

import styles from "./nav.module.css";
import { useStrings } from "./i18n";
import type { Catalog } from "./i18n/en";
import { useTRPC } from "./trpc";
import { MAIN_ID } from "./main-id";
import { WORKER_HOME } from "./role";
import { useRole } from "./use-role";

type Destination = {
  href: string;
  // The destination's name in the catalog (`nav`).
  label: keyof Catalog["nav"];
  // Other addresses that are part of this destination.
  also?: string[];
};

const links: Destination[] = [
  { href: "/today", label: "today" },
  { href: "/schedule", label: "schedule" },
  { href: "/hours", label: "hours" },
  { href: "/jobs", label: "jobs", also: ["/customers"] },
  { href: "/invoices", label: "invoices" },
  { href: "/people", label: "people" },
];
// A worker's office is one screen (role.ts).
const workerLinks: Destination[] = [{ href: WORKER_HOME, label: "me" }];

export function Nav() {
  const { t } = useStrings();
  const worker = useRole() === "worker";
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  // The lists a screen opens on and that take no range. Schedule and Hours ask for a week
  // of their own choosing and keep the last one on screen while the next loads.
  const warm = (href: string) => {
    if (worker) return;
    const fetch = {
      job: () => void queryClient.prefetchQuery(trpc.job.list.queryOptions()),
      customer: () => void queryClient.prefetchQuery(trpc.customer.list.queryOptions()),
      invoice: () => void queryClient.prefetchQuery(trpc.invoice.list.queryOptions()),
      people: () => void queryClient.prefetchQuery(trpc.people.list.queryOptions()),
    };
    if (href === "/jobs") [fetch.job, fetch.customer].forEach((f) => f());
    if (href === "/invoices") [fetch.invoice, fetch.job].forEach((f) => f());
    if (href === "/people") fetch.people();
    // Schedule opens among the company's people and the jobs beside its week.
    if (href === "/schedule") [fetch.people, fetch.job].forEach((f) => f());
  };
  // Escape closes the menu and hands focus back to the button that opened it.
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== "Escape" || !open) return;
    setOpen(false);
    toggle.current?.focus();
  };
  return (
    <nav className={styles.nav} aria-label={t.navigation} onKeyDown={onKeyDown}>
      <button
        ref={toggle}
        type="button"
        className={styles.toggle}
        aria-expanded={open}
        aria-controls="office-nav"
        onClick={() => setOpen((o) => !o)}
      >
        {t.menu}
      </button>
      <div id="office-nav" className={`${styles.groups} ${open ? styles.open : ""}`}>
        <ul className={styles.list}>
          {(worker ? workerLinks : links).map(({ href, label, also = [] }) => {
            // A screen beneath a destination (an invoice's page under Invoices) or beside
            // it (Customers beside Jobs) keeps it marked.
            const here = path === href;
            const within =
              here || [href, ...also].some((a) => path === a || path.startsWith(`${a}/`));
            return (
              <li key={href}>
                <Link
                  href={href}
                  className={`${styles.link} ${within ? styles.current : ""}`}
                  aria-current={here ? "page" : within ? "true" : undefined}
                  onClick={() => {
                    // Narrow, the choice closes the menu and hides the link that had the
                    // focus: the focus goes to the screen, not to nothing.
                    if (open) {
                      setOpen(false);
                      requestAnimationFrame(() =>
                        document.getElementById(MAIN_ID)?.focus(),
                      );
                    }
                  }}
                  onMouseEnter={() => warm(href)}
                  onFocus={() => warm(href)}
                >
                  {t.nav[label]}
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </nav>
  );
}
