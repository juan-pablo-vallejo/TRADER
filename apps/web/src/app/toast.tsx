"use client";

// A toast: one line that says what was just done, with at most one action (Undo, or a
// refused change opened again). It waits while the pointer or the focus is on it, so nobody
// loses the action while reaching for it. Once pressed, the action keeps it up until the
// screen gives it the outcome, said in the same place; a refusal stays until closed.
//
// Ctrl or Cmd+Z runs the action while the toast shows, unless the focus is in a field
// where those keys undo typing. When the focus has fallen to the page (the shift it was on
// is gone), or nobody has moved it since the act (`takes`), it goes to the action; when the
// toast, or its action, goes while holding the focus, the focus goes to the page's heading,
// never nowhere. A modal panel makes the page behind it inert and covers it, so while one is
// open the toast is drawn inside it.
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { createPortal } from "react-dom";

import controls from "./controls.module.css";
import { useStrings } from "./i18n";
import { comes, goes, placed } from "./leaving";
import styles from "./toast.module.css";

const TOAST_MS = 8000;

// Where the toast is drawn: the last modal panel opened, or the page.
function host(): Element {
  const open = document.querySelectorAll("dialog:modal");
  return open.length > 0 ? open[open.length - 1]! : document.body;
}
// Told whenever a panel opens, closes or leaves the page.
function hosts(changed: () => void): () => void {
  const watch = new MutationObserver(changed);
  watch.observe(document.body, {
    subtree: true,
    attributeFilter: ["open"],
    childList: true,
  });
  return () => watch.disconnect();
}
const nowhere = () => null;

// Fields where Ctrl or Cmd+Z undoes typing. A radio, a checkbox or a select has no typing
// to undo, so the keys are the toast's there.
const TYPED = new Set([
  "text",
  "search",
  "email",
  "tel",
  "url",
  "password",
  "number",
  "date",
  "time",
]);
function typing(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable || target.tagName === "TEXTAREA") return true;
  return target instanceof HTMLInputElement && TYPED.has(target.type);
}

// The page's own heading, made focusable from a script only: where the focus goes when what
// held it is gone and nothing on the page is its place (a closed panel too, side-panel.tsx).
// By keyboard, when the browser shows its ring, it is brought into sight; under a pointer the
// page stays where it is.
export function toHeading(): void {
  const h1 = document.querySelector<HTMLElement>("main h1");
  if (h1 === null) return;
  if (!h1.hasAttribute("tabindex")) h1.tabIndex = -1;
  h1.focus({ preventScroll: true });
  if (h1.matches(":focus-visible")) h1.scrollIntoView({ block: "center" });
}

export function Toast({
  text,
  action,
  onAction,
  busy = false,
  takes = false,
  stays = false,
  onDone,
}: {
  text: string;
  // The one action, or none: a toast that only says what happened.
  action?: string;
  onAction?: () => void;
  // An answer has not come, to the action or to what the toast says: it waits, saying so.
  busy?: boolean;
  // Nobody has moved the focus since the act it speaks of: the action takes it from wherever
  // a closing panel left it.
  takes?: boolean;
  // A refusal: it waits to be closed, by its own Close, rather than going by itself.
  stays?: boolean;
  onDone: () => void;
}) {
  const { t } = useStrings();
  const [held, setHeld] = useState(false);
  // Read again as the toast is put on the page: a screen that closes its panel in the same
  // render as it raises the toast still had the panel when the toast first chose, and React
  // moves it before anything waits a frame. A frame late, a slow machine let the closing
  // panel give the focus back first (side-panel.tsx), and Undo never had it.
  const where = useSyncExternalStore<Element | null>(hosts, host, nowhere);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  // Whether the focus is inside the toast: a node removed from the page fires no blur.
  const focused = useRef(false);
  // The action, then Close on one that stays. The first is one button through every word it
  // says, so the focus on it is kept when Undo gives way to a refusal.
  const buttons = [
    ...(action === undefined ? [] : [{ name: action, press: onAction, waits: busy }]),
    ...(stays ? [{ name: t.close, press: onDone, waits: false }] : []),
  ];
  const hasButton = buttons.length > 0;
  const act = useRef(onAction);
  const waiting = useRef(busy);
  useLayoutEffect(() => {
    act.current = onAction;
    waiting.current = busy;
  }, [onAction, busy]);

  useEffect(() => {
    if (held || busy || stays) return;
    const timer = setTimeout(onDone, TOAST_MS);
    return () => clearTimeout(timer);
  }, [held, busy, stays, onDone]);

  // Off with the toast itself, not a moment after it: the keys undo only what is on the page.
  useLayoutEffect(() => {
    const keys = (e: KeyboardEvent) => {
      if (
        e.key.toLowerCase() !== "z" ||
        !(e.ctrlKey || e.metaKey) ||
        e.shiftKey ||
        e.altKey
      )
        return;
      if (act.current === undefined || waiting.current || typing(e.target)) return;
      e.preventDefault();
      act.current();
    };
    document.addEventListener("keydown", keys);
    return () => document.removeEventListener("keydown", keys);
  }, []);

  // Focus that fell to the page goes to the action, so the keyboard reaches it in time: as
  // the action comes, and once more after the frame, since the toast can appear while a panel
  // that is closing still holds the focus (Remove, in the shift's panel). This frame's check
  // runs before the panel's own return of the focus, which then leaves it where it is. From
  // elsewhere it is taken as the action comes alone, never again from a panel opened later.
  const took = useRef(false);
  useEffect(() => {
    if (where === null || !hasButton) return;
    const free = () => {
      const active = document.activeElement;
      if ((takes && !took.current) || active === null || active === document.body)
        button.current?.focus();
    };
    free();
    const frame = requestAnimationFrame(() => {
      free();
      took.current = true;
    });
    return () => cancelAnimationFrame(frame);
  }, [where, hasButton, takes]);

  // The last button gone while it held the focus: the heading takes it, until the screen
  // puts it somewhere better (the shift that came back).
  useLayoutEffect(() => {
    if (!hasButton && focused.current) {
      focused.current = false;
      toHeading();
    }
  }, [hasButton]);
  // It comes in, there and in a panel that opens meanwhile, and leaves a picture that goes by
  // itself (leaving.ts): with the toast, its action and its keys are gone.
  useLayoutEffect(() => {
    const el = box.current;
    if (el === null) return;
    placed("message", el);
    comes("message", { box: el, text: el });
  }, [where]);
  useLayoutEffect(
    () => () => {
      if (focused.current) toHeading();
      // Drawn anew in each place, so it is the last one drawn that goes.
      const el = box.current;
      if (el !== null) goes("message", { box: el, text: el });
    },
    [],
  );

  if (where === null) return null;
  return createPortal(
    <div
      ref={box}
      className={
        where === document.body ? styles.toast : `${styles.toast} ${styles.inPanel}`
      }
      role="status"
      data-toast
      onPointerEnter={() => setHeld(true)}
      onPointerLeave={() => setHeld(false)}
      onFocus={() => {
        focused.current = true;
        setHeld(true);
      }}
      onBlur={() => {
        focused.current = false;
        setHeld(false);
      }}
    >
      <span className="body">{text}</span>
      {hasButton && (
        <span className={styles.buttons}>
          {buttons.map(({ name, press, waits }, i) => (
            <button
              key={i}
              ref={i === 0 ? button : undefined}
              type="button"
              className={controls.secondary}
              aria-busy={waits || undefined}
              aria-disabled={waits || undefined}
              onClick={() => {
                if (!waits) press?.();
              }}
            >
              {name}
              {waits && <span className={controls.dots}>…</span>}
            </button>
          ))}
        </span>
      )}
    </div>,
    where,
  );
}
