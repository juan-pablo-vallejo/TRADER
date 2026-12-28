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
// Nothing typed, the list is what the person can do, under those words. Something typed, a
// line that is a record ends in what it is ("Harbor View Condos · Job"); an act and a screen
// are their own name.
//
// A text field that is a `combobox` over a `listbox`, inside a native modal `<dialog>`:
// the browser keeps Tab inside, closes it on Escape and makes the page behind inert.
// Mounted by header.tsx.
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState } from "react";

import { choose, startOf } from "./beside";
import { itemsOf, search, stepped, type Item } from "./command-items";
import styles from "./command-menu.module.css";
import controls from "./controls.module.css";
import { askAgain } from "./failure";
import { useStrings } from "./i18n";
import { mayLeave } from "./leave-guard";
import { LoadingRows } from "./loading-rows";
import { MAIN_ID } from "./main-id";
import { useChord } from "./mod-key";
import { heardIn } from "./press";
import { useTRPC } from "./trpc";
import { useRole } from "./use-role";

function Menu({ onClose }: { onClose: () => void }) {
  const { t } = useStrings();
  const s = t.command;
  const trpc = useTRPC();
  const router = useRouter();
  const ref = useRef<HTMLDialogElement>(null);
  const opener = useRef<Element>(null);
  // A line was chosen, and the page is left for it.
  const went = useRef(false);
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
  const lists = reads.enabled ? [people, jobs, customers, invoices] : [];
  const loading = lists.some((q) => q.isPending);
  // A list that did not load may hold the name: nothing found is then not said of it.
  const unread = lists.some((q) => q.data === undefined);
  // The hint in the field, short where the field is.
  const [narrow] = useState(() => window.matchMedia("(width < 768px)").matches);
  const hint = role === "worker" ? s.placeholderWorker : s.placeholder;

  useEffect(() => {
    const dialog = ref.current;
    if (dialog === null) return;
    if (!dialog.open) {
      opener.current = document.activeElement;
      // The focus goes to its first control, the field.
      dialog.showModal();
    }
    const heard = heardIn(dialog);
    return () => {
      heard?.();
      const from = opener.current;
      if (went.current || !(from instanceof HTMLElement && from.isConnected)) return;
      // Opened from a line of the person's menu, which has closed over it since: back to
      // the name that opens that menu.
      const closed = from.closest("details:not([open])");
      (closed?.querySelector("summary") ?? from).focus();
    };
  }, []);

  const run = (item: Item | undefined) => {
    if (item === undefined) return;
    // The focus goes with the choice: into the record, into the form an act opens
    // (side-panel.tsx), else to the page, which stays at its top.
    const go = () => {
      router.push(item.href);
      if (item.record !== undefined) choose(item.record);
      else if (item.kind !== "action")
        requestAnimationFrame(() =>
          document.getElementById(MAIN_ID)?.focus({ preventScroll: true }),
        );
    };
    // A page with something not saved asks first (leave-guard.ts). Kept there, the menu
    // closes all the same and the focus goes back where it was before the menu opened.
    went.current = mayLeave(item.href, window.location.href, go);
    onClose();
    if (went.current) go();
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

  const option = (item: Item) => (
    <div
      key={item.id}
      id={optionId(item)}
      role="option"
      aria-selected={item === current}
      className={`${styles.option} ${item.detail === "" ? "" : styles.two}`}
      // The field keeps the focus: a press must not take it.
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => run(item)}
    >
      <span className={styles.name}>{item.label}</span>
      {item.detail !== "" && (
        <span className={`secondary ${styles.detail}`}>{item.detail}</span>
      )}
      {item.kind !== "action" && item.kind !== "screen" && (
        <span className={`secondary ${styles.kind}`}>{s.kinds[item.kind]}</span>
      )}
    </div>
  );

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
        {/* The field, and a Close beside it: a phone has no Esc. */}
        <div className={styles.head}>
          <input
            className={controls.input}
            type="text"
            role="combobox"
            aria-label={s.title}
            aria-expanded="true"
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={current === undefined ? undefined : optionId(current)}
            autoComplete="off"
            spellCheck={false}
            placeholder={narrow && role !== "worker" ? s.placeholderShort : hint}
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
          <button
            type="button"
            className={styles.close}
            aria-label={t.close}
            onClick={onClose}
          >
            <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
              <path d="M3 3l10 10M13 3L3 13" />
            </svg>
          </button>
        </div>
        {/* While the lists are still on their way and nothing is found yet: placeholder rows,
            as every list here has, never the word. */}
        {found.length === 0 && loading && (
          <div className={styles.wait}>
            <LoadingRows rows={3} />
          </div>
        )}
        <div id={listId} role="listbox" aria-label={s.results} className={styles.list}>
          {/* What the person can do stands under its own words: a group's name, which is no
              option, so the arrows pass it by. */}
          {query.trim() === "" && found[0]?.kind === "action" ? (
            <div role="group" aria-labelledby={`${listId}-acts`}>
              <div id={`${listId}-acts`} className={`secondary ${styles.acts}`}>
                {s.whatYouCanDo}
              </div>
              {found.map(option)}
            </div>
          ) : (
            found.map(option)
          )}
        </div>
        <div className={found.length === 0 && !loading ? styles.none : undefined}>
          <div role="status">
            {found.length === 0 && !loading && (
              <>
                <p>{unread ? s.unread : s.none}</p>
                {!unread && <p className="secondary">{hint}</p>}
              </>
            )}
          </div>
          {found.length === 0 && !loading && unread && (
            <button
              type="button"
              className={controls.secondary}
              onClick={() => {
                askAgain(lists);
                // The button goes with what it said; what is found is chosen from the field.
                if (ref.current !== null) startOf(ref.current)?.focus();
              }}
            >
              {t.tryAgain}
            </button>
          )}
        </div>
        {/* The keys, from 768 up; narrower, where there is no keyboard, what a finger does,
            and nothing where there is nothing to choose. */}
        <p className={`secondary ${styles.foot} ${styles.hintKeys}`}>
          {found.length === 0 ? s.hintNone : s.hint}
        </p>
        {found.length > 0 && (
          <p className={`secondary ${styles.foot} ${styles.hintTouch}`}>{s.hintTouch}</p>
        )}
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
      const other = document.querySelector("dialog:modal:not([data-command])");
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
