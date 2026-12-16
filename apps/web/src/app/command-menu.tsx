"use client";

// The command menu: Ctrl or Cmd + K, or the header's button. Type to jump to a screen, a
// person, a job, a customer or an invoice, or to run one of the office's "new" actions or
// Export hours. The lists are the four the office already holds (the same queries its
// screens make, read when the menu opens); nothing is searched on the server
// (command-items.ts).
// Each action is an address (`/schedule?do=shift`, `/people?do=invite`), so it can be
// linked to. The menu holds at most the 500 newest invoices, which is all `invoice.list`
// answers. The header's button names the key of the person's own keyboard (mod-key.ts);
// both keys work on every machine.
//
// A text field that is a `combobox` over a `listbox`, inside a native modal `<dialog>`:
// the browser keeps Tab inside, closes it on Escape and makes the page behind inert. No
// library: cmdk 1.1.1 brings four Radix packages, a dialog among them (its package on npm,
// read 2026-11-20), for what the platform's dialog and some sixty lines here already do, and this
// office's style policy allows no inline style where Clerk is not the identity. Mounted
// by header.tsx.
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState } from "react";

import { itemsOf, search, stepped, type Item } from "./command-items";
import styles from "./command-menu.module.css";
import controls from "./controls.module.css";
import { useStrings } from "./i18n";
import { mayLeave } from "./leave-guard";
import { LoadingRows } from "./loading-rows";
import { useChord } from "./mod-key";
import { useTRPC } from "./trpc";
import { useRole } from "./use-role";

function Menu({ onClose }: { onClose: () => void }) {
  const { t } = useStrings();
  const s = t.command;
  const trpc = useTRPC();
  const router = useRouter();
  const ref = useRef<HTMLDialogElement>(null);
  const listId = useId();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  // A worker's menu holds their three screens and reads none of the office's lists.
  const role = useRole();
  const reads = { enabled: role !== "worker" };
  const people = useQuery(trpc.people.list.queryOptions(undefined, reads));
  const jobs = useQuery(trpc.job.list.queryOptions(undefined, reads));
  const customers = useQuery(trpc.customer.list.queryOptions(undefined, reads));
  const invoices = useQuery(trpc.invoice.list.queryOptions(undefined, reads));
  const items = useMemo(
    () =>
      itemsOf(
        t,
        {
          people: people.data,
          jobs: jobs.data,
          customers: customers.data,
          invoices: invoices.data?.items,
        },
        role,
      ),
    [t, role, people.data, jobs.data, customers.data, invoices.data?.items],
  );
  const found = search(items, query);
  const loading =
    reads.enabled && [people, jobs, customers, invoices].some((q) => q.isPending);

  useEffect(() => {
    const dialog = ref.current;
    if (dialog === null || dialog.open) return;
    const opener = document.activeElement;
    dialog.showModal();
    // The field is what a person came to type in: the dialog would give the focus to
    // its first control, which is Close.
    dialog.querySelector("input")?.focus();
    return () => {
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, []);

  const run = (item: Item | undefined) => {
    if (item === undefined) return;
    // A page with something not saved asks first (leave-guard.ts). Kept there, the menu
    // closes all the same and the focus goes back where it was before the menu opened.
    const leave = mayLeave(item.href, window.location.href);
    onClose();
    if (leave) router.push(item.href);
  };
  const optionId = (item: Item) => `${listId}-${item.id}`;
  const current = found[Math.min(active, found.length - 1)];
  const currentId = current === undefined ? undefined : optionId(current);

  // The highlighted result stays in view as the arrows move it, so Enter never opens
  // something unseen.
  useEffect(() => {
    if (currentId !== undefined) {
      document.getElementById(currentId)?.scrollIntoView({ block: "nearest" });
    }
  }, [currentId]);

  return (
    <dialog
      ref={ref}
      className={styles.menu}
      data-command
      aria-label={s.title}
      onClose={onClose}
      // A press on the backdrop is a press on the dialog itself, outside its box.
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className={styles.box}>
        {/* Its name and a Close, as every panel's head has: a phone has no Esc. */}
        <div className={styles.head}>
          <label className="label" htmlFor={`${listId}-input`}>
            {s.title}
          </label>
          <button type="button" className={controls.secondary} onClick={onClose}>
            {t.close}
          </button>
        </div>
        <input
          id={`${listId}-input`}
          className={controls.input}
          type="text"
          role="combobox"
          aria-expanded="true"
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={current === undefined ? undefined : optionId(current)}
          autoComplete="off"
          spellCheck={false}
          placeholder={s.placeholder}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              setActive((a) =>
                stepped(
                  Math.min(a, Math.max(found.length - 1, 0)),
                  e.key === "ArrowDown" ? 1 : -1,
                  found.length,
                ),
              );
            } else if (e.key === "Enter") {
              e.preventDefault();
              run(current);
            }
          }}
        />
        {/* While the lists are still on their way and nothing is found yet: placeholder rows,
            as every list here has, never the word. */}
        {found.length === 0 && loading && <LoadingRows rows={3} />}
        <ul id={listId} role="listbox" aria-label={s.results} className={styles.list}>
          {found.map((item) => (
            <li
              key={item.id}
              id={optionId(item)}
              role="option"
              aria-selected={item === current}
              className={styles.option}
              // The field keeps the focus: a press must not take it.
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => run(item)}
            >
              <span className={`label ${styles.kind}`}>{s.kinds[item.kind]}</span>
              <span className="body">{item.label}</span>
              {item.detail !== "" && <span className="secondary">{item.detail}</span>}
            </li>
          ))}
        </ul>
        <p className={`secondary ${styles.foot}`} role="status">
          {found.length === 0 ? (
            loading ? (
              ""
            ) : (
              s.none
            )
          ) : (
            // The keys, from 768 up; narrower, where there is no keyboard, what a finger does.
            <>
              <span className={styles.hintKeys}>{s.hint}</span>
              <span className={styles.hintTouch}>{s.hintTouch}</span>
            </>
          )}
        </p>
      </div>
    </dialog>
  );
}

export function CommandMenu() {
  const { t } = useStrings();
  const [open, setOpen] = useState(false);
  const chord = useChord();
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== "k" || !(event.ctrlKey || event.metaKey)) return;
      if (event.altKey || event.shiftKey) return;
      // Over another panel it would be a second modal: that panel is finished first.
      const other = document.querySelector("dialog[open]:not([data-command])");
      if (other !== null) return;
      event.preventDefault();
      setOpen((o) => !o);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);
  return (
    <>
      {/* Before the button, so the account is always what follows it (the stylesheet's
          `.opener + *`); a modal dialog is drawn in the top layer wherever it stands. */}
      {open && <Menu onClose={() => setOpen(false)} />}
      {/* Drawn as a field on the navy; folded to its icon below 768 and where the header's
          row is short of room (header-row.tsx), its word then kept for a screen reader. */}
      <button
        type="button"
        className={styles.opener}
        // Named by its visible word alone, so what is said is what is seen (WCAG 2.5.3);
        // the key it answers to is said apart.
        aria-keyshortcuts="Control+K Meta+K"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        <svg
          className={styles.glass}
          viewBox="0 0 16 16"
          aria-hidden="true"
          focusable="false"
        >
          <circle cx="7" cy="7" r="4.75" />
          <path d="m10.5 10.5 3.5 3.5" />
        </svg>
        <span className={styles.word}>{t.command.open}</span>
        <kbd className={styles.cap} aria-hidden="true">
          {chord("K")}
        </kbd>
      </button>
    </>
  );
}
