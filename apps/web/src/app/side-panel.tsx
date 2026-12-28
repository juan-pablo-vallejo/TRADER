"use client";

// The side panel: one thing's details, or one form, over the screen that asked. A native
// `<dialog>` opened modal, so the page behind is inert, Tab stays inside, and Escape
// closes it. A record's, in a window with the room (use-wide.ts), is not modal: it stands
// beside its list, which stays in use, with the focus on the record's row (beside.ts).
//
// Its head (the title, a line under it, Close) and its foot (the open form's buttons,
// panel-foot.tsx) stay in view while the body scrolls between them. Focus goes back
// to what opened it when it closes: the cell, the shift, the button; for a record, its own
// row, the control `returnTo` names (data-table.tsx, `data-open`); for one the address opened,
// the button `opensFrom` names; with none of them on the page, its heading. Whether a panel
// is open is the screen's to keep, in the address (use-url-filters.ts, `usePanel`).
//
// With something typed and not sent, whatever would close it, or put another in its place,
// asks first, once, in the foot in place of the buttons (leave-guard.ts).
import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import controls from "./controls.module.css";
import { controlAt, isShown, listTop, rowControl, rowIndex, tabFrom } from "./beside";
import { useStrings } from "./i18n";
import { askOnLinks, guardLeaving, otherPanel } from "./leave-guard";
import { comes, goes, placed, swaps } from "./leaving";
import { inFront, type Panel, PanelContext, useSecondPress } from "./panel-foot";
import styles from "./side-panel.module.css";
import { ToneIcon } from "./status-badge";
import { toHeading } from "./toast";
import { useWide, wideNow } from "./use-wide";

// The head and the foot stay pinned over the panel's body: how tall each stands now, for what
// is brought into view to stop between them (side-panel.module.css, `--pinned`, `--foot`).
function measure(
  dialog: HTMLElement | null,
  head: HTMLElement | null,
  foot: HTMLElement | null,
): void {
  if (dialog === null || head === null || foot === null) return;
  dialog.style.setProperty("--pinned", `${head.offsetHeight}px`);
  dialog.style.setProperty("--foot", `${foot.offsetHeight}px`);
}

// A field that is typed in: what it holds is lost with the panel. A choice in a list, a box
// or a switch is made again in a moment.
const isTyped = (el: EventTarget | null): el is HTMLInputElement | HTMLTextAreaElement =>
  el instanceof HTMLTextAreaElement ||
  (el instanceof HTMLInputElement && !["checkbox", "radio"].includes(el.type));
// A key that may change a date or a time in its field, where the browser may say so only
// once the focus leaves it.
const TIMES = ["date", "time", "datetime-local"];
const PASSING = ["Tab", "Escape", "Enter", "Shift", "Control", "Alt", "Meta"];
// A refusal standing in the panel: what was sent is still there, not saved. A list that did
// not load (failure.tsx, a block of its own) holds nothing of the person's.
const REFUSED = '[aria-invalid="true"], [role="alert"]:not(div)';

export function SidePanel({
  title,
  sub,
  onClose,
  keys,
  returnTo,
  opensFrom,
  opensAt = "field",
  children,
}: {
  title: string;
  // One line under the title: what the panel holds, or what its form does.
  sub?: string;
  onClose: () => void;
  // The names it stands under in the address (use-url-filters.ts, usePanel): an address that
  // changes one of them leaves this panel. None for a list of keys, which holds nothing.
  keys?: readonly string[];
  // The key of the record's row (data-table.tsx, `data-open`), for a record's panel: with
  // another key it is another record's, in the same place.
  returnTo?: string;
  // The page's button that opens it, by its `data-opens`: where the focus goes back when the
  // address opened the panel, or when the button that did has gone.
  opensFrom?: string;
  // Where the focus lands as it opens modal: a form's first field, or the top (its Close) for a
  // record read before it is changed, so its title and what it says come first.
  opensAt?: "field" | "top";
  children: ReactNode;
}) {
  const { t } = useStrings();
  const wide = useWide();
  const beside = returnTo !== undefined && wide;
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  // What had the focus when the panel opened, kept across a development double mount.
  const opener = useRef<Element | null>(null);
  const router = useRouter();
  // The fields typed in and not sent. One that has left the panel (an editor closed, another
  // record opened) holds nothing.
  const typed = useRef(new Set<Element>());
  // Those of the form sent last: a question may still answer it with Cancel.
  const sent = useRef<Element[]>([]);
  // Something was typed or sent here, so a refusal is of the person's own.
  const touched = useRef(false);
  // What was typed was given up: nothing asks again until more is.
  const discarded = useRef(false);
  // What was pressed with something typed in this record, waiting for the answer; null when
  // nothing asks.
  const [asking, setAsking] = useState<{ go: () => void; of?: string } | null>(null);
  const leaving = asking !== null && asking.of === returnTo ? asking : null;
  const setLeaving = (go: (() => void) | null) =>
    setAsking(go === null ? null : { go, of: returnTo });
  const keep = useRef<HTMLButtonElement>(null);
  const field = useRef<HTMLElement | null>(null);
  const second = useSecondPress();
  const questionId = useId();
  const head = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const foot = useRef<HTMLDivElement>(null);
  // The foot's two places, for what the panel's forms and acts draw there.
  const [row, setRow] = useState<Element | null>(null);
  const [question, setQuestion] = useState<Element | null>(null);
  useEffect(() => {
    if (head.current === null || foot.current === null) return;
    const resized = new ResizeObserver(() =>
      measure(ref.current, head.current, foot.current),
    );
    resized.observe(head.current);
    resized.observe(foot.current);
    return () => resized.disconnect();
  }, []);
  // The question takes the focus, on the answer that loses nothing: at once, and again two
  // frames later, when what asked (the command menu) has closed and given it back.
  useEffect(() => {
    if (leaving === null) return;
    keep.current?.focus();
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        const button = keep.current;
        if (button?.closest("[role=group]")?.contains(document.activeElement) === false)
          button.focus();
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [leaving]);
  // It comes in as it opens, another record's text as it takes the place of the one before,
  // and a picture of it leaves once it is off the page (leaving.ts). Nothing waits for them.
  useLayoutEffect(() => {
    const [dialog, text] = [ref.current, body.current];
    if (dialog === null || text === null) return;
    placed("panel", dialog);
    return () => goes("panel", { box: dialog, text });
  }, []);
  useLayoutEffect(() => {
    if (beside && ref.current !== null && body.current !== null)
      comes("panel", { box: ref.current, text: body.current });
  }, [beside]);
  const written = useRef(returnTo);
  useLayoutEffect(() => {
    if (written.current === returnTo) return;
    written.current = returnTo;
    if (ref.current !== null && body.current !== null)
      swaps({ box: ref.current, text: body.current });
  }, [returnTo]);
  // Opened, and turned from one kind into the other as the window takes the room or loses
  // it: what is typed, and the focus in it, stay.
  const opened = useRef(false);
  useEffect(() => {
    const dialog = ref.current;
    // The page's first draw does not know the window: the next one does.
    if (dialog === null || (returnTo !== undefined && wideNow() !== wide)) return;
    const active = document.activeElement;
    // What had the focus is what opened the panel: it gets the focus back.
    if (!opened.current) opener.current = active;
    if (beside) {
      if (dialog.matches(":modal")) {
        dialog.close();
        dialog.open = true;
        if (active instanceof HTMLElement && dialog.contains(active)) active.focus();
      }
    } else if (!dialog.matches(":modal")) {
      // Not closed in the cleanup: closing would fire `close` and report a dismissal nobody
      // made when React mounts an effect twice in development. Unmounting removes the dialog.
      dialog.showModal();
      if (body.current !== null) comes("panel", { box: dialog, text: body.current });
      // The focus goes to what the panel is for: the field a form marks `data-autofocus`,
      // else its first field, else the browser's choice, its Close.
      const field =
        opensAt === "top"
          ? dialog.querySelector<HTMLElement>("[data-close]")
          : (dialog.querySelector<HTMLElement>("[data-autofocus]") ??
            dialog.querySelector<HTMLElement>(
              "input:not([type=hidden]):not([disabled]), select:not([disabled]), textarea:not([disabled])",
            ));
      if (opened.current && active instanceof HTMLElement && dialog.contains(active))
        active.focus();
      else field?.focus();
    }
    opened.current = true;
    // As it opens, and as the window crosses: what it opens at is fixed then.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [beside, wide]);
  // Opened again on a change that was refused: that is not saved either. Read once the foot is
  // drawn, where the refusal stands.
  useEffect(() => {
    if (row !== null && ref.current?.matches(":modal") === true)
      touched.current ||= ref.current.querySelector(REFUSED) !== null;
  }, [row]);
  // Another record in its place: nothing of the one before is left, and it starts at its top.
  const held = useRef(returnTo);
  useEffect(() => {
    if (held.current === returnTo) return;
    held.current = returnTo;
    typed.current.clear();
    sent.current = [];
    field.current = null;
    touched.current = false;
    discarded.current = false;
    ref.current?.scrollTo(0, 0);
  }, [returnTo]);
  // Beside its list, a record leaves the focus on its row, and gives it there where the row's
  // own opener is covered or nothing has it. Its title is said once.
  const said = useRef<HTMLParagraphElement>(null);
  const shown = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (returnTo === undefined || shown.current === returnTo) return;
    shown.current = returnTo;
    if (!beside) return;
    const active = document.activeElement;
    if (
      active === document.body ||
      !isShown(active) ||
      ref.current?.contains(active) === true
    )
      rowControl(returnTo)?.focus({ preventScroll: true });
    if (said.current !== null) said.current.textContent = title;
    // Once a record: a title that changes under it is not another.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [beside, returnTo]);
  // Beside its list it starts where the list does, wherever the page is scrolled to.
  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!beside || dialog === null) return;
    const place = () => dialog.style.setProperty("--list-top", `${listTop()}px`);
    place();
    const sized = new ResizeObserver(place);
    const page = dialog.closest("main");
    if (page !== null) sized.observe(page);
    window.addEventListener("scroll", place, { passive: true });
    window.addEventListener("resize", place);
    return () => {
      sized.disconnect();
      window.removeEventListener("scroll", place);
      window.removeEventListener("resize", place);
    };
  }, [beside]);
  // Tab goes from the record's row into the panel and from its end on to the next row.
  useEffect(() => {
    if (!beside || returnTo === undefined) return;
    const onTab = (e: KeyboardEvent) => {
      const dialog = ref.current;
      if (e.key !== "Tab" || e.altKey || e.ctrlKey || e.metaKey || e.defaultPrevented)
        return;
      if (dialog === null || !inFront(dialog)) return;
      const to = tabFrom(dialog, returnTo, e.shiftKey);
      if (to === "past") {
        dialog.inert = true;
        setTimeout(() => {
          dialog.inert = false;
        });
      } else if (to !== null) {
        e.preventDefault();
        to.focus();
      }
    };
    document.addEventListener("keydown", onTab);
    return () => document.removeEventListener("keydown", onTab);
  }, [beside, returnTo]);
  // Where the record's row stands, for the focus once the row has left the list.
  const place = useRef(-1);
  const record = useRef(returnTo);
  useEffect(() => {
    if (returnTo === undefined) return;
    record.current = returnTo;
    const at = rowIndex(returnTo);
    if (at !== -1) place.current = at;
  });
  useEffect(() => {
    // Registered on every mount, the second of a development double mount included, so the
    // focus goes back however the panel was mounted.
    return () => {
      const back = () => {
        // A record's own row comes first: a panel opened by its address has no opener, and
        // the page may have put the focus anywhere as it loaded. What a button opened goes
        // back to that button, and to the page's main one where the address opened it. A
        // record that left the list goes back to the row that took its place.
        const named =
          record.current !== undefined
            ? (rowControl(record.current) ?? controlAt(place.current))
            : document.querySelector<HTMLElement>(`[data-opens="${opensFrom}"]`);
        const was = opener.current;
        const from =
          was instanceof HTMLElement && was.isConnected && was !== document.body
            ? was
            : null;
        const to = record.current === undefined ? (from ?? named) : (named ?? from);
        if (to !== null) to.focus();
        else toHeading();
      };
      // Two frames after the close, and only if nothing holds the focus then: the router may
      // drop it as the address is rewritten, and what the screen focused meanwhile keeps it.
      // A change the panel made says so in a toast whose Undo has the focus by then
      // (toast.tsx).
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          const now = document.activeElement;
          // On the record's own row, it goes from the control that stood in for its opener
          // to the opener, in sight again.
          const row = now?.closest<HTMLElement>("tr[data-row]")?.dataset.row;
          if (now === null || now === document.body || row === (record.current ?? null))
            back();
        }),
      );
    };
    // Once, as the panel opens: the button it returns to is fixed then.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // The question an act of the panel asks now (row-editor.tsx), one at a time.
  const standing = useRef<((back: boolean) => void) | null>(null);
  const ask = useCallback((cancel: (back: boolean) => void) => {
    standing.current?.(false);
    standing.current = cancel;
    // A form that was sent and asks first is not sent yet.
    for (const el of sent.current) typed.current.add(el);
    sent.current = [];
    return () => {
      if (standing.current === cancel) standing.current = null;
    };
  }, []);
  // Whether the panel holds something not saved: typed and not sent, or refused.
  const holds = (): boolean =>
    !discarded.current &&
    ([...typed.current].some((el) => el.isConnected) ||
      (touched.current && ref.current?.querySelector(REFUSED) != null));
  // Whether what was pressed may go ahead. With something not saved it is asked about, and
  // `go` waits for the answer; an act's question standing meanwhile is withdrawn.
  const may = (go: () => void): boolean => {
    if (!holds()) return true;
    const active = document.activeElement;
    if (isTyped(active) && ref.current?.contains(active) === true) field.current = active;
    standing.current?.(false);
    second.opened(performance.now());
    setLeaving(go);
    return false;
  };
  const leave = (go: () => void) => {
    if (may(go)) go();
  };
  // Back to what was being typed.
  const stay = () => {
    setLeaving(null);
    const held = field.current;
    const other =
      ref.current?.querySelector<HTMLElement>('[aria-invalid="true"]') ??
      ref.current?.querySelector<HTMLElement>("[data-close]");
    (held?.isConnected ? held : other)?.focus();
  };
  const discard = () => {
    const go = leaving?.go;
    discarded.current = true;
    typed.current.clear();
    setLeaving(null);
    go?.();
  };
  // Escape: it goes on with what is typed, answers the act's question with Cancel, or
  // closes the panel.
  const escaped = () => {
    if (leaving !== null) stay();
    else if (standing.current !== null) standing.current(true);
    else leave(onClose);
  };
  // What the listeners put in place once call, as the panel stands now.
  const now = useRef({ escaped, may, leave, holds, onClose, asking: false });
  useEffect(() => {
    now.current = { escaped, may, leave, holds, onClose, asking: leaving !== null };
  });
  // Escape is caught as a key, before the browser acts on it: from inside a date or time
  // field Chrome closes the dialog without a `cancel` to stop. `onCancel` stays for whatever
  // else asks the dialog to close.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.isComposing || !inFront(ref.current)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      now.current.escaped();
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, []);
  // A link, another record, the command menu, Back and the closing of the tab ask here too. A
  // Back made while the question stands is its answer.
  const names = keys?.join(" ");
  useEffect(() => {
    if (names === undefined) return;
    const lifts = [
      guardLeaving((href, go) => now.current.may(go ?? (() => router.push(href))), {
        leaves: otherPanel(names.split(" ")),
        holds: () => now.current.holds(),
        asking: () => now.current.asking,
      }),
      askOnLinks(),
    ];
    return () => lifts.forEach((lift) => lift());
  }, [names, router]);
  const panel = useMemo<Panel>(
    () => ({
      row,
      question,
      ask,
      close: () => now.current.onClose(),
      leave: (go) => now.current.leave(go),
      // What an act took is sent; what else is typed is not.
      acted: (from) => {
        const part = from?.closest("form, section");
        for (const el of typed.current) if (part?.contains(el)) typed.current.delete(el);
        sent.current = [];
      },
    }),
    [row, question, ask],
  );
  const typedIn = (target: EventTarget) => {
    if (!isTyped(target)) return;
    typed.current.add(target);
    touched.current = true;
    discarded.current = false;
    field.current = target;
    // Typing again is an answer: it goes on.
    setLeaving(null);
  };
  return (
    <dialog
      ref={ref}
      className={styles.panel}
      aria-labelledby={titleId}
      // Drawn open only beside its list: a modal one is opened by the effect above.
      open={beside}
      // Closed by the browser itself: the screen forgets the panel. Not where it was only
      // turned from one kind into the other.
      onClose={(e) => {
        if (!e.currentTarget.open) onClose();
      }}
      onCancel={(e) => {
        e.preventDefault();
        escaped();
      }}
      // A browser brings only the first line of a box of text into view. A pressed one stays
      // where it was pressed.
      onFocus={(e) => {
        if (e.target instanceof HTMLTextAreaElement && !e.target.matches(":active"))
          e.target.scrollIntoView({ block: "nearest" });
      }}
      onChange={(e) => typedIn(e.target)}
      onInput={(e) => typedIn(e.target)}
      onKeyDown={(e) => {
        const at = e.target;
        if (!(at instanceof HTMLInputElement) || !TIMES.includes(at.type)) return;
        if (!e.ctrlKey && !e.metaKey && !PASSING.includes(e.key)) typedIn(at);
      }}
      onSubmit={(e) => {
        sent.current = [...typed.current].filter(
          (el) => (el as HTMLInputElement).form === e.target,
        );
        for (const el of sent.current) typed.current.delete(el);
        touched.current = true;
        discarded.current = false;
        setLeaving(null);
      }}
    >
      {returnTo !== undefined && (
        <p ref={said} className="visually-hidden" aria-live="polite" />
      )}
      <div ref={head} className={styles.head}>
        <div>
          <h2 id={titleId} className="title">
            {title}
          </h2>
          {sub !== undefined && <p className="secondary">{sub}</p>}
        </div>
        <button
          type="button"
          className={styles.close}
          aria-label={t.close}
          onClick={() => leave(onClose)}
          data-close
        >
          <svg
            width={12}
            height={12}
            viewBox="0 0 12 12"
            aria-hidden="true"
            focusable="false"
          >
            <path d="m1 1 10 10M11 1 1 11" fill="none" stroke="currentColor" />
          </svg>
        </button>
      </div>
      <PanelContext.Provider value={panel}>
        <div ref={body} className={styles.body}>
          {children}
        </div>
      </PanelContext.Provider>
      <div ref={foot} className={styles.foot}>
        <div ref={setRow} className={styles.slot} />
        <div ref={setQuestion} className={styles.slot} />
        <div className={styles.slot}>
          {leaving !== null && (
            <div role="group" aria-labelledby={questionId}>
              <p id={questionId} className={`body ${controls.note} ${styles.unsaved}`}>
                <ToneIcon tone="attention" />
                <span>
                  <strong className="body-strong">{t.unsaved.said}</strong>{" "}
                  {t.unsaved.ask}
                </span>
              </p>
              <div className={styles.row}>
                <button
                  ref={keep}
                  type="button"
                  className={controls.secondary}
                  aria-describedby={questionId}
                  onPointerDown={second.onPointerDown}
                  onClick={(e) => {
                    if (!second.isSecond(e)) stay();
                  }}
                >
                  {t.unsaved.keep}
                </button>
                <button
                  type="button"
                  className={controls.textAction}
                  aria-describedby={questionId}
                  onPointerDown={second.onPointerDown}
                  onClick={(e) => {
                    if (!second.isSecond(e)) discard();
                  }}
                >
                  {t.unsaved.discard}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </dialog>
  );
}
