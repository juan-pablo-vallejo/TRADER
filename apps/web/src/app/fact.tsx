"use client";

// One thing a panel says of its record (a job's status, a person's number), as its value: its
// name over it, what it means under it, and at its right end the button that changes it. That
// button opens the choice in the value's place, with a Save and a Cancel of its own, and has
// the focus again once it closes; what the change came to is said on the same line. Whose turn
// it is to be open is the panel's to keep, so one at a time stands open.
import { type ReactNode, useEffect, useRef, useState } from "react";

import controls from "./controls.module.css";
import styles from "./fact.module.css";
import { useStrings } from "./i18n";
import { Note } from "./note";
import { narrowNow } from "./use-wide";

export function Fact({
  label,
  value,
  hint,
  act,
  end,
  open = false,
  onOpen,
  note = null,
  tone,
  children,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  // What the button is called, starting with the word it shows. None for what is only said.
  act?: string;
  // In that button's place, an act done with no choice to make (Make an admin).
  end?: ReactNode;
  open?: boolean;
  onOpen?: () => void;
  note?: string | null;
  tone?: "info" | "saved";
  // The choice, in the value's place while it is open.
  children?: ReactNode;
}) {
  const { t } = useStrings();
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const was = useRef(open);
  useEffect(() => {
    if (was.current === open) return;
    was.current = open;
    if (open) {
      box.current?.querySelector<HTMLElement>(":is(input, select, textarea)")?.focus();
      // Its Save and Cancel too, under the field, where the window is a phone's.
      if (narrowNow()) box.current?.scrollIntoView({ block: "nearest" });
    } else if (document.activeElement === document.body) button.current?.focus();
  }, [open]);
  return (
    <div ref={box} className={styles.fact} data-fact>
      {open ? (
        <div className={styles.choice}>{children}</div>
      ) : (
        <>
          <div className={styles.said}>
            <p className="secondary">{label}</p>
            <div className={styles.value}>{value}</div>
            {hint !== undefined && <p className="secondary">{hint}</p>}
          </div>
          {act !== undefined && (
            <button
              ref={button}
              type="button"
              className={controls.textAction}
              aria-label={act}
              onClick={onOpen}
            >
              {t.change}
            </button>
          )}
          {end !== undefined && <div className={styles.end}>{end}</div>}
        </>
      )}
      <div className={styles.note}>
        <Note text={note} tone={tone} />
      </div>
    </div>
  );
}

// The record as the screen last read it, or as a save just answered it, until the next read.
export function useStored<R>(read: R): [R, (stored: R) => void] {
  const [held, setHeld] = useState<{ from: R; stored: R } | null>(null);
  return [
    held !== null && held.from === read ? held.stored : read,
    (stored) => setHeld({ from: read, stored }),
  ];
}
