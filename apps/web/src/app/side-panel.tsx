"use client";

// The side panel: one thing's details, or one form, over the screen that asked. A native
// `<dialog>` opened modal, so the page behind is inert, Tab stays inside, and Escape
// closes it. A record's, in a window with the room (use-wide.ts), is not modal: it stands
// beside its list, which stays in use, with the focus on the record's row (beside.ts). On a
// page with a second column that is where it stands (`pane`), the same panel all along: what
// is typed in it outlives a window made wider or narrower. In a narrow window (below 768 px)
// every panel is the whole window under the header, whose menu stays in use: not modal
// either, and the page behind it is out of sight and out of reach (theme.css, `data-whole`).
// Its Close is then a way back that says where to.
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
  Fragment,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
  type RefObject,
} from "react";

import { BackMark } from "./arrow";
import controls from "./controls.module.css";
import {
  controlAt,
  isShown,
  listTop,
  rowControl,
  rowIndex,
  tabFrom,
  toWindow,
} from "./beside";
import { useStrings } from "./i18n";
import { askOnLinks, guardLeaving, otherPanel } from "./leave-guard";
import { comes, goes, placed, swaps } from "./leaving";
import { inFront, type Panel, PanelContext, useSecondPress } from "./panel-foot";
import styles from "./side-panel.module.css";
import { ToneIcon } from "./status-badge";
import { toHeading } from "./toast";
import { narrowNow, paneNow, useNarrow, useWide, wideNow } from "./use-wide";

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
// The page a panel was opened from, by its own title.
const pageTitle = () => document.querySelector("main h1")?.textContent ?? "";
const untitled = () => "";
const never = () => () => undefined;

// What stands beside a list starts where the list does, wherever the page is scrolled to
// (`--list-top`): under the strip of controls once the list has gone under it.
export function useListTop(
  ref: RefObject<HTMLElement | null>,
  on: boolean,
  pane = true,
): void {
  useLayoutEffect(() => {
    const box = ref.current;
    if (!on || box === null) return;
    const place = () => {
      box.style.setProperty("--list-top", `${listTop(pane && paneNow())}px`);
      toWindow(box);
    };
    place();
    const sized = new ResizeObserver(place);
    const page = box.closest("main");
    if (page !== null) sized.observe(page, { box: "border-box" });
    window.addEventListener("scroll", place, { passive: true });
    window.addEventListener("resize", place);
    return () => {
      sized.disconnect();
      window.removeEventListener("scroll", place);
      window.removeEventListener("resize", place);
    };
  }, [ref, on, pane]);
}

export function SidePanel({
  title,
  says = title,
  sub,
  tools,
  onClose,
  keys,
  returnTo,
  refused = false,
  opensFrom,
  opensAt = "field",
  pane = false,
  place: named,
  children,
}: {
  title: string;
  // What a screen reader is told as a record comes, where its title alone does not name it (a
  // person's day).
  says?: string;
  // One line under the title: what the panel holds, whose the record is, or what its form does.
  sub?: ReactNode;
  // Controls of the panel's own beside its Close (the arrows to the flagged days).
  tools?: ReactNode;
  onClose: () => void;
  // The names it stands under in the address (use-url-filters.ts, usePanel): an address that
  // changes one of them leaves this panel. None for a list of keys, which holds nothing.
  keys?: readonly string[];
  // The key of the record's row (data-table.tsx, `data-open`), for a record's panel: with
  // another key it is another record's, in the same place.
  returnTo?: string;
  // Opened again on a change that was refused: what stands in it is not saved.
  refused?: boolean;
  // The page's button that opens it, by its `data-opens`: where the focus goes back when the
  // address opened the panel, or when the button that did has gone.
  opensFrom?: string;
  // Where the focus lands as it opens modal: a form's first field, or the top (its Close) for a
  // record read before it is changed, so its title and what it says come first.
  opensAt?: "field" | "top";
  // The page has a second column for it in a window with the room.
  pane?: boolean;
  // What the way back names in a narrow window, where the page's own title says too little
  // ("Hours, Dec 14–20").
  place?: string;
  children: ReactNode;
}) {
  const { t } = useStrings();
  const wide = useWide();
  const beside = returnTo !== undefined && wide;
  const whole = useNarrow();
  const page = useSyncExternalStore(never, pageTitle, untitled);
  const leadsTo = named ?? page;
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
  // The whole window: a message stands over its buttons (theme.css, `--at-foot`).
  useEffect(() => {
    const buttons = foot.current;
    if (!whole || buttons === null) return;
    const root = document.documentElement;
    const tell = () => root.style.setProperty("--panel-now", `${buttons.offsetHeight}px`);
    tell();
    const sized = new ResizeObserver(tell);
    sized.observe(buttons);
    return () => {
      sized.disconnect();
      root.style.removeProperty("--panel-now");
    };
  }, [whole]);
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
    // Read before the page behind goes out of sight, and what opened the panel with it.
    if (whole) opener.current ??= document.activeElement;
    if ((beside || whole) && ref.current !== null && body.current !== null)
      comes("panel", { box: ref.current, text: body.current });
  }, [beside, whole]);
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
    if (
      dialog === null ||
      narrowNow() !== whole ||
      (returnTo !== undefined && wideNow() !== wide)
    )
      return;
    const active = document.activeElement;
    const inside = active instanceof HTMLElement && dialog.contains(active);
    // What had the focus is what opened the panel: it gets the focus back.
    if (!opened.current && !whole) opener.current = active;
    const modal = dialog.matches(":modal");
    if (beside || whole) {
      if (modal) {
        dialog.close();
        dialog.open = true;
        if (inside) active.focus();
      }
    } else if (!modal) {
      // Not closed in the cleanup: closing would fire `close` and report a dismissal nobody
      // made when React mounts an effect twice in development. Unmounting removes the dialog.
      dialog.showModal();
      if (body.current !== null) comes("panel", { box: dialog, text: body.current });
    }
    if (!beside && (!modal || !opened.current)) {
      // The focus goes to what the panel is for: the field a form marks `data-autofocus`,
      // else its first field, else the top, its Close.
      const top = dialog.querySelector<HTMLElement>("[data-close]");
      const field =
        opensAt === "top"
          ? top
          : (dialog.querySelector<HTMLElement>("[data-autofocus]") ??
            dialog.querySelector<HTMLElement>(
              "input:not([type=hidden]):not([disabled]), select:not([disabled]), textarea:not([disabled])",
            ) ??
            top);
      if (opened.current && inside) active.focus();
      else field?.focus();
    }
    opened.current = true;
    // As it opens, and as the window crosses: what it opens at is fixed then.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [beside, whole, wide]);
  // Opened again on a change that was refused: that is not saved either. Read once the foot is
  // drawn, where the refusal stands.
  useEffect(() => {
    const dialog = ref.current;
    if (
      row !== null &&
      dialog !== null &&
      (refused || dialog.matches(":modal, [data-whole]"))
    )
      touched.current ||= dialog.querySelector(REFUSED) !== null;
  }, [row, refused]);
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
  // own opener is covered or nothing has it; a control of the panel's head that led to it
  // keeps it. It is said once, and so is one that takes another's place over the page.
  const said = useRef<HTMLParagraphElement>(null);
  const shown = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (returnTo === undefined || shown.current === returnTo) return;
    // The page's first draw does not know the window: the next one does.
    if (wideNow() !== wide) return;
    const another = shown.current !== undefined;
    shown.current = returnTo;
    if (!beside && !another) return;
    const active = document.activeElement;
    const led = another && head.current?.contains(active) === true;
    if (
      beside &&
      !led &&
      (active === document.body ||
        !isShown(active) ||
        ref.current?.contains(active) === true)
    )
      rowControl(returnTo)?.focus({ preventScroll: true });
    if (said.current !== null) said.current.textContent = says;
    // Once a record: a title that changes under it is not another.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [beside, wide, returnTo]);
  useListTop(ref, beside || whole, pane);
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
  const button = useRef(opensFrom);
  useEffect(() => {
    button.current = opensFrom;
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
        const pressed =
          button.current === undefined
            ? null
            : document.querySelector<HTMLElement>(`[data-opens="${button.current}"]`);
        const named =
          (isShown(pressed) ? pressed : null) ??
          (record.current === undefined
            ? null
            : (rowControl(record.current) ?? controlAt(place.current)));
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
          const opens = now instanceof HTMLElement ? now.dataset.open : undefined;
          const own =
            record.current !== undefined && [row, opens].includes(record.current);
          if (now === null || now === document.body || own) back();
        }),
      );
    };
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
  // The first thing in a whole window, where it is the way back over the title; the last of
  // the head's row in a panel. Read and reached where it is seen.
  const close = (
    <button
      key="close"
      type="button"
      className={styles.close}
      // Close at every width, by name too: as a way back it says so before the words
      // seen ("Close, People").
      aria-label={whole && leadsTo !== "" ? `${t.close}, ${leadsTo}` : t.close}
      onClick={() => leave(onClose)}
      data-close
    >
      {whole ? (
        <BackMark />
      ) : (
        <svg
          width={12}
          height={12}
          viewBox="0 0 12 12"
          aria-hidden="true"
          focusable="false"
        >
          <path
            d="m1 1 10 10M11 1 1 11"
            fill="none"
            stroke="currentColor"
            strokeWidth={1.75}
          />
        </svg>
      )}
      {whole && <span>{leadsTo === "" ? t.close : leadsTo}</span>}
    </button>
  );
  const titled = (
    <Fragment key="title">
      <div>
        <h2 id={titleId} className="title">
          {title}
        </h2>
        {sub !== undefined && <p className="secondary">{sub}</p>}
      </div>
      {tools !== undefined && <div className={styles.tools}>{tools}</div>}
    </Fragment>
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
      className={`${styles.panel} ${pane ? styles.pane : ""}`.trim()}
      aria-labelledby={titleId}
      // Drawn open beside its list and as the whole window: a modal one is opened by the
      // effect above.
      open={beside || whole}
      data-whole={whole ? "" : undefined}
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
      {/* A page's band when it is the whole window (`data-navy`, badge.module.css). */}
      <div ref={head} className={styles.head} data-navy={whole || undefined}>
        {whole ? [close, titled] : [titled, close]}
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
