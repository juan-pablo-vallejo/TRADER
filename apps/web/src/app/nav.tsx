"use client";

// The office navigation, in the header's row (header.tsx): tabs from 768 px up, and below
// it a Menu button whose list lies over the page. The role's destinations
// (destinations.ts), an admin's six or a worker's three. What a screen may do is still the
// API's answer, and the menu lists none it would refuse (use-role.tsx). Customers is not a
// tab of its own: its title stands beside Jobs' in the band (jobs-titles.tsx), and it keeps
// Jobs marked. Settings is behind the person's name and in the command menu.
//
// A link fetches its screen's list when the pointer or the keyboard reaches it, so the rows
// are usually there before the click lands (query-client.ts keeps them fresh for 30 s).
import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { destinationsOf } from "./destinations";
import header from "./header.module.css";
import styles from "./nav.module.css";
import { useStrings } from "./i18n";
import { useTRPC } from "./trpc";
import { MAIN_ID } from "./main-id";
import { useRole } from "./use-role";

export function Nav() {
  const { t } = useStrings();
  const role = useRole();
  const worker = role === "worker";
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
  // Narrow, the list lies over the page, and closes as the person's menu does (account.tsx):
  // by a press outside it, by the focus arriving outside it, and by Escape wherever the focus
  // is, which hands the focus back to the button that opened it. The focus lost to nothing
  // closes nothing.
  const own = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (e: Event) => {
      if (!own.current?.contains(e.target as Node)) setOpen(false);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      toggle.current?.focus();
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);
  return (
    <nav ref={own} className={styles.nav} aria-label={t.navigation}>
      <button
        ref={toggle}
        type="button"
        className={`${styles.toggle} ${header.opens}`}
        aria-expanded={open}
        aria-controls="office-nav"
        onClick={(e) => {
          // Safari gives a pressed button no focus: Tab goes on from here all the same.
          e.currentTarget.focus();
          setOpen((o) => !o);
        }}
      >
        {t.menu}
      </button>
      <div id="office-nav" className={`${styles.groups} ${open ? styles.open : ""}`}>
        <ul className={styles.list}>
          {destinationsOf(role).map(({ href, label, also = [] }) => {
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
                  data-word={t.nav[label]}
                  aria-current={here ? "page" : within ? "true" : undefined}
                  onClick={() => {
                    // Narrow, the choice closes the menu and hides the link that had the
                    // focus: the focus goes to the screen, not to nothing, and the screen
                    // stays at its top.
                    if (open) {
                      setOpen(false);
                      requestAnimationFrame(() =>
                        document.getElementById(MAIN_ID)?.focus({ preventScroll: true }),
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
