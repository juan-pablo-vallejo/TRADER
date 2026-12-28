// The section every editor is built from, and the destructive action, which says what it will do
// before it does it.
import {
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
  type Ref,
} from "react";
import { createPortal } from "react-dom";

import controls from "./controls.module.css";
import { useStrings } from "./i18n";
import { inFront, PanelContext, useSecondPress } from "./panel-foot";
import table from "./table.module.css";

// A section of an editor; the heading is for a section holding more than one field. `ref`
// is for one saved by itself, whose refused field takes the focus.
export function EditorSection({
  heading,
  children,
  ref,
}: {
  heading?: string;
  children: ReactNode;
  ref?: Ref<HTMLElement>;
}) {
  return (
    <section ref={ref} className={table.section}>
      {heading !== undefined && <h3 className="body-strong">{heading}</h3>}
      {children}
    </section>
  );
}

// A destructive action: ceremony matches consequence. The first press
// only shows what will happen, in a sentence, with the action and a way out; the second does
// it. Never a bare "Are you sure?". The second press of a double click, or of two quick taps,
// is no answer (panel-foot.tsx, useSecondPress). In a side panel the question stands in the
// foot, in place of its buttons, with the act as the red one; the button that asked keeps its
// room, unseen, until it is answered. Escape answers it with Cancel, wherever the focus is.
// `quiet` is the text form, for removing one item of a list.
// Focus moves to Cancel, the safe choice, so a held Enter cannot confirm; both buttons are
// described by the sentence, so a screen reader reads the consequence with them; and focus
// returns to the first button when the question closes. With `acknowledge`, the question
// also holds a checkbox carrying that sentence, and the destructive button stays disabled
// until it is ticked: the tick is asked for again every time the
// question opens.
export function DestructiveAction({
  label,
  more = "",
  act = `${label}${more}`,
  effect,
  disabled,
  quiet = false,
  plain = false,
  main = false,
  acknowledge,
  guard,
  onConfirm,
}: {
  label: string;
  // The rest of its name for a screen reader, where what stands beside it says it to the eye:
  // "Reverse", then " the payment of $100.00". The question's own button says it whole.
  more?: string;
  // What the question's own button is called, where the one that asks says less (Save).
  act?: string;
  effect: string;
  disabled: boolean;
  quiet?: boolean;
  // An act that destroys nothing and can be turned back (a setting, a role, a status):
  // asked first all the same, but drawn as an ordinary button, apart from Void and
  // Deactivate.
  plain?: boolean;
  // The page's main button (issuing a draft): what cannot be turned back, and is still the
  // next step.
  main?: boolean;
  acknowledge?: string;
  // Asked as the button is pressed, before the question opens: false, and no question is
  // asked. For a value whose form is wrong, so no consequence is stated for what would
  // then be refused; the caller says what is wrong at the field.
  guard?: () => boolean;
  onConfirm: () => void;
}) {
  const { t } = useStrings();
  const [asking, setAsking] = useState(false);
  const [ticked, setTicked] = useState(false);
  const effectId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef(false);
  const second = useSecondPress();
  const panel = useContext(PanelContext);
  const group = useRef<HTMLDivElement>(null);
  // The act was confirmed here, and the button holds the focus while it is on its way.
  const [confirmed, setConfirmed] = useState(false);
  useEffect(() => {
    if (!asking && returnFocus.current) {
      returnFocus.current = false;
      trigger.current?.focus();
    }
  }, [asking]);
  const close = useCallback((back = true) => {
    returnFocus.current = back;
    setAsking(false);
    setTicked(false);
  }, []);
  const askIn = panel?.ask;
  useEffect(() => {
    if (!asking) return;
    // In a panel, Escape is the panel's to hear (side-panel.tsx).
    if (askIn !== undefined) return askIn(close);
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || !inFront(group.current)) return;
      e.preventDefault();
      close();
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [asking, askIn, close]);
  const look = main
    ? controls.primary
    : plain
      ? controls.secondary
      : controls.destructive;
  // After a confirmed act the button is the one that has the focus. Disabled, it would
  // lose it to the page while the act is on its way, so it refuses the press itself
  // and says so to a screen reader, as a button that writes does (write-button.tsx).
  const held = disabled && confirmed;
  const button = (
    <button
      ref={trigger}
      type="button"
      className={`${quiet ? controls.quiet : look} ${asking ? table.asked : ""}`.trim()}
      disabled={disabled && !held}
      aria-busy={held || undefined}
      aria-disabled={held || undefined}
      onClick={(e) => {
        if (disabled) return;
        if (guard !== undefined && !guard()) return;
        second.opened(e.timeStamp);
        setConfirmed(false);
        setAsking(true);
      }}
    >
      {label}
      {more !== "" && <span className="visually-hidden">{more}</span>}
      {held && <span className={controls.dots}>…</span>}
    </button>
  );
  if (!asking) return button;
  const question = (
    <div ref={group} className={table.confirm} role="group" aria-label={act}>
      <p id={effectId} className={panel === null ? "secondary" : "body"}>
        {effect}
      </p>
      {acknowledge !== undefined && (
        <label className={controls.check}>
          <input
            type="checkbox"
            checked={ticked}
            onChange={(e) => setTicked(e.target.checked)}
          />
          <span className="secondary">{acknowledge}</span>
        </label>
      )}
      <div className={controls.actions}>
        <button
          type="button"
          className={panel === null ? look : controls.primary}
          disabled={disabled || (acknowledge !== undefined && !ticked)}
          aria-describedby={effectId}
          onPointerDown={second.onPointerDown}
          onClick={(e) => {
            if (second.isSecond(e)) return;
            close();
            setConfirmed(true);
            panel?.acted(trigger.current);
            onConfirm();
          }}
        >
          {act}
        </button>
        <button
          type="button"
          autoFocus
          className={controls.textAction}
          aria-describedby={effectId}
          onClick={() => close()}
        >
          {t.cancel}
        </button>
      </div>
    </div>
  );
  if (panel === null || panel.question === null) return question;
  return (
    <>
      {button}
      {createPortal(question, panel.question)}
    </>
  );
}
