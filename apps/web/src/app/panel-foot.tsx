"use client";

// What stands in a side panel's foot (side-panel.tsx): the buttons of the form that is
// open, with what came of the last press, and in their place the question an act asks first
// (row-editor.tsx). Each is drawn into the foot from where it is written, so a form keeps
// its own state and its buttons are in view however long it is.
import {
  createContext,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
  useContext,
  useEffect,
  useRef,
} from "react";
import { createPortal } from "react-dom";

import controls from "./controls.module.css";
import { useStrings } from "./i18n";
import { DOUBLE_TAP_MS } from "./press";
import styles from "./side-panel.module.css";

export type Panel = {
  // Where the buttons are drawn, and where an act's question is; null until the panel is on
  // the page.
  row: Element | null;
  question: Element | null;
  close: () => void;
  // Does what would lose what is typed, once the person agrees where something is.
  leave: (go: () => void) => void;
  // A form stands open in the panel, a correction or a fact's choice: Escape closes it first,
  // with its own `cancel`. What it returns is called once the form is gone.
  opens: (cancel: () => void) => () => void;
  // An act was confirmed, by the button given: what its own part held typed is sent.
  acted: (from: Element | null) => void;
  // An act asks: the question standing before it is withdrawn, and Escape answers this one
  // with `cancel`, which is told whether the focus goes back. What it returns is called once
  // the question is gone.
  ask: (cancel: (back: boolean) => void) => () => void;
};
export const PanelContext = createContext<Panel | null>(null);

// For a form inside a panel, which closes without the panel: Escape is its Cancel. Null for
// one that has none of its own.
export function useCancels(cancel: (() => void) | null) {
  const opens = useContext(PanelContext)?.opens;
  const now = useRef(cancel);
  useEffect(() => {
    now.current = cancel;
  });
  const own = cancel !== null;
  useEffect(() => {
    if (!own || opens === undefined) return;
    return opens(() => now.current?.());
  }, [own, opens]);
}

// The buttons of a panel's one open form, in one row: the main button, named by `form` when
// it is a form's; Cancel; what the last press came to; and at the row's end the act that
// removes. A refusal takes the line over the buttons (side-panel.module.css).
export function PanelFoot({
  children,
  over,
  onCancel,
  note,
  end,
  start,
}: {
  children?: ReactNode;
  // Why the main button waits, on the line over it.
  over?: ReactNode;
  // What Cancel does: closes the panel, unless it closes one form in it. Null for a button
  // that opens a form, where there is nothing to cancel.
  onCancel?: (() => void) | null;
  note?: ReactNode;
  end?: ReactNode;
  // An act that is words alone, in the main button's place.
  start?: ReactNode;
}) {
  const { t } = useStrings();
  const panel = useContext(PanelContext);
  useCancels(onCancel ?? null);
  if (panel === null || panel.row === null) return null;
  return createPortal(
    <div className={styles.row}>
      {over !== undefined && <div className={styles.over}>{over}</div>}
      {start !== undefined && <div className={styles.words}>{start}</div>}
      {children}
      {onCancel !== null && (
        <button
          type="button"
          className={`${controls.textAction} ${styles.cancel}`}
          onClick={() => panel.leave(onCancel ?? panel.close)}
        >
          {t.cancel}
        </button>
      )}
      {note !== undefined && <div className={styles.note}>{note}</div>}
      {end !== undefined && <div className={styles.end}>{end}</div>}
    </div>,
    panel.row,
  );
}

// Tells the second press of a double click, or of two quick taps, from an answer: a
// question's own button may just have come to stand under it. A browser counts a mouse's
// presses. Safari on a phone calls every tap the first, so a finger's are told by the time
// since the question opened.
export function useSecondPress() {
  const openedAt = useRef(0);
  const byTouch = useRef(false);
  return {
    opened: (at: number) => {
      openedAt.current = at;
    },
    onPointerDown: (e: PointerEvent) => {
      byTouch.current = e.pointerType === "touch";
    },
    isSecond: (e: MouseEvent) =>
      e.detail > 1 || (byTouch.current && e.timeStamp - openedAt.current < DOUBLE_TAP_MS),
  };
}

// Whether a key pressed now is for what `el` stands in: no modal dialog is over it, and no
// menu of the header's is open.
export function inFront(el: Element | null): boolean {
  if (el === null) return false;
  if (
    document.querySelector('header :is(details[open], [aria-expanded="true"])') !== null
  )
    return false;
  const top = [...document.querySelectorAll("dialog:modal")].at(-1);
  return top === undefined || top.contains(el);
}
