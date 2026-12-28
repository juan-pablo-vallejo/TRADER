// The two pieces every editor is built from — a section, and the footer where a destructive
// button stands last and alone — and the destructive action itself, which says what it will do
// before it does it.
import { useEffect, useId, useRef, useState, type ReactNode, type Ref } from "react";

import controls from "./controls.module.css";
import { useStrings } from "./i18n";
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

export function EditorFooter({ children }: { children: ReactNode }) {
  return <div className={table.footer}>{children}</div>;
}

// Two quick taps of a finger, at the most this far apart in ms.
const DOUBLE_TAP_MS = 500;

// A destructive action: ceremony matches consequence. The first press
// only shows what will happen, in a sentence, with the action and a way out; the second does
// it. Never a bare "Are you sure?". The second press of a double click, or of two quick taps,
// is no answer: the question's own button may just have come to stand under it.
// `quiet` is the text form, for removing one item of a list.
// Focus moves to Cancel, the safe choice, so a held Enter cannot confirm; both buttons are
// described by the sentence, so a screen reader reads the consequence with them; and focus
// returns to the first button when the question closes. With `acknowledge`, the question
// also holds a checkbox carrying that sentence, and the destructive button stays disabled
// until it is ticked: the tick is asked for again every time the
// question opens.
export function DestructiveAction({
  label,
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
  const openedAt = useRef(0);
  const byTouch = useRef(false);
  // The act was confirmed here, and the button holds the focus while it is on its way.
  const [confirmed, setConfirmed] = useState(false);
  useEffect(() => {
    if (!asking && returnFocus.current) {
      returnFocus.current = false;
      trigger.current?.focus();
    }
  }, [asking]);
  const close = () => {
    returnFocus.current = true;
    setAsking(false);
    setTicked(false);
  };
  const look = main
    ? controls.primary
    : plain
      ? controls.secondary
      : controls.destructive;
  if (!asking) {
    // After a confirmed act the button is the one that has the focus. Disabled, it would
    // lose it to the page while the act is on its way, so it refuses the press itself
    // and says so to a screen reader, as a button that writes does (write-button.tsx).
    const held = disabled && confirmed;
    return (
      <button
        ref={trigger}
        type="button"
        className={quiet ? controls.quiet : look}
        disabled={disabled && !held}
        aria-disabled={held || undefined}
        onClick={(e) => {
          if (disabled) return;
          if (guard !== undefined && !guard()) return;
          openedAt.current = e.timeStamp;
          setConfirmed(false);
          setAsking(true);
        }}
      >
        {label}
      </button>
    );
  }
  return (
    <div className={table.confirm} role="group" aria-label={label}>
      <p id={effectId} className="secondary">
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
          className={look}
          disabled={disabled || (acknowledge !== undefined && !ticked)}
          aria-describedby={effectId}
          onPointerDown={(e) => {
            byTouch.current = e.pointerType === "touch";
          }}
          onClick={(e) => {
            // A browser counts a mouse's presses. Safari on a phone calls every tap the
            // first, so a finger's are told by the time since the question opened.
            const again =
              e.detail > 1 ||
              (byTouch.current && e.timeStamp - openedAt.current < DOUBLE_TAP_MS);
            if (again) return;
            close();
            setConfirmed(true);
            onConfirm();
          }}
        >
          {label}
        </button>
        <button
          type="button"
          autoFocus
          className={controls.textAction}
          aria-describedby={effectId}
          onClick={close}
        >
          {t.cancel}
        </button>
      </div>
    </div>
  );
}
