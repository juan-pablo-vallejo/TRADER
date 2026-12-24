"use client";

// The form field: the `label` above, the control, then a refusal and the field's hint
// beneath. The control is the child, so an input, a select and a textarea share one
// wrapper and one label rule.
//
// One pattern for a field that is wrong, whoever found it wrong:
//
// - The browser, as the form is sent (empty and required, an email that is not one): its
//   bubble is held back and the office's own sentence stands in the chosen language
//   (refusal.ts). A change to the control takes the sentence away.
// - The screen or the server: the screen passes the sentence as `error` and takes it away
//   itself.
//
// Either way the sentence sits directly under the control, the control is marked invalid
// and described by it, and the hint stays where it was, below. A form marks every refused
// field on one press and gives the focus to the first (`focusFirstRefused`).
import { useEffect, useRef, useState, type ReactNode, type SyntheticEvent } from "react";

import controls from "./controls.module.css";
import { useStrings } from "./i18n";
import { refusalOf } from "./refusal";
import { ToneIcon } from "./status-badge";

type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

// The focus to the first refused field of a form, in the page's order, once the refusals
// just set are on the page. A form that checks its own fields beside the browser's calls
// `form.checkValidity()`, sets its own refusals, then this.
export function focusFirstRefused(form: HTMLElement | null): void {
  requestAnimationFrame(() => {
    form?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  });
}

export function Field({
  id,
  label,
  className = "",
  error = null,
  hint,
  children,
}: {
  id: string;
  label: string;
  className?: string;
  // The screen's or the server's refusal of this field's value.
  error?: string | null;
  hint?: ReactNode;
  children: ReactNode;
}) {
  const { t } = useStrings();
  const [refusal, setRefusal] = useState<string | null>(null);
  const refusalId = `${id}-refusal`;
  const hintId = `${id}-hint`;
  // What the browser holds the form back for comes first: it is what stops the next press.
  const said = refusal ?? error;
  const hinted = hint !== undefined && hint !== null && hint !== false;
  const marked = useRef(false);
  // The control's own ties to the sentence and the hint, set on the element: the control
  // is the child's to draw, and keeps whatever else it describes itself with.
  useEffect(() => {
    const control = document.getElementById(id) as Control | null;
    if (control === null) return;
    const others = (control.getAttribute("aria-describedby") ?? "")
      .split(/\s+/)
      .filter((token) => token !== "" && token !== refusalId);
    // The refusal is read first. A hint the control already names is left as it is.
    const tokens = [
      ...(said !== null ? [refusalId] : []),
      ...others,
      ...(hinted && !others.includes(hintId) ? [hintId] : []),
    ];
    if (tokens.length === 0) control.removeAttribute("aria-describedby");
    else control.setAttribute("aria-describedby", tokens.join(" "));
    // Only the mark this field set is this field's to take away: a control that marks
    // itself keeps its own.
    if (said !== null) {
      control.setAttribute("aria-invalid", "true");
      marked.current = true;
    } else if (marked.current) {
      control.removeAttribute("aria-invalid");
      marked.current = false;
    }
  }, [id, refusalId, hintId, said, hinted]);
  const refuse = (e: SyntheticEvent) => {
    const control = e.target as Control;
    e.preventDefault();
    setRefusal(refusalOf(control.validity, t));
    const first = [...(control.form?.elements ?? [])].find(
      (el) => "validity" in el && !(el as Control).validity.valid,
    );
    if (first === control) control.focus();
  };
  return (
    <div
      className={`${controls.field} ${className}`}
      onInvalid={refuse}
      onChange={() => {
        if (refusal !== null) setRefusal(null);
      }}
    >
      <label className="label" htmlFor={id}>
        {label}
      </label>
      {children}
      {said !== null && (
        <p id={refusalId} className={`secondary ${controls.error}`} role="alert">
          <ToneIcon tone="problem" />
          {said}
        </p>
      )}
      {hinted && (
        <p id={hintId} className={`secondary ${controls.caption}`}>
          {hint}
        </p>
      )}
    </div>
  );
}
