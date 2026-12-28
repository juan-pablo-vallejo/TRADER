// The result note: one `secondary` line at the control that caused it, announced to a screen
// reader. "Saved." reads in the done tone, "No change." in the second ink, an informational
// line in ink; anything else is a refusal or a failure, in ink and announced at once, after
// the problem's mark, or after the attention's where nobody can tell whether it went through.
// A refusal stands over the control, the rest beside it or under it, and where is for the
// place that draws it to say.
import { useEffect, useRef } from "react";
import controls from "./controls.module.css";
import { useStrings } from "./i18n";
import { fieldInUse } from "./in-use";
import { ToneIcon } from "./status-badge";
import { type Catalog, en } from "./i18n/en";
import { es } from "./i18n/es";

type Tone = "saved" | "neutral" | "info" | "error" | "unknown";

// What is said where no answer came: what was asked may have been done. Hours names the day
// before it.
const UNKNOWN = [en, es].flatMap((t: Catalog) => [
  t.requestFailed,
  t.personPanel.signOutFailed,
  t.schedule.unknownOutcome,
  t.schedule.copyFailed,
  t.invoices.unknownOutcome,
  t.correctionUnknown,
  t.correctionUnsent,
]);

// The form that a button beside the note sends, where both stand in a foot, out of the form.
function sentBeside(note: HTMLElement): HTMLFormElement | null {
  for (let at = note.parentElement; at !== null; at = at.parentElement) {
    const button = at.querySelector<HTMLButtonElement>(
      ":scope > button[form], :scope > * > button[form]",
    );
    if (button !== null) return button.form;
  }
  return null;
}

// Whether the person is by now in a field that is no part of what the note answers: its form,
// or its fact (fact.tsx).
function isElsewhere(note: HTMLElement): boolean {
  const field = fieldInUse();
  if (field === null) return false;
  const own = note.closest("form, [data-fact]") ?? sentBeside(note);
  return own?.contains(field) !== true;
}

export function Note({
  text,
  tone,
  over = false,
}: {
  text: string | null;
  tone?: Tone;
  // A whole sentence, or a file's name: in a panel's foot it takes the line over the buttons,
  // as a refusal does, and they stay where they are.
  over?: boolean;
}) {
  const { t } = useStrings();
  // "Saved." or "No change." said before the language changed is said again in the new
  // one, and keeps its tone: never a "Saved." in English, marked as a refusal, on a
  // Spanish page.
  const said =
    text === en.saved || text === es.saved
      ? t.saved
      : text === en.unchanged || text === es.unchanged
        ? t.unchanged
        : text;
  const shown: Tone | null =
    said === null
      ? null
      : UNKNOWN.some((words) => said.endsWith(words))
        ? "unknown"
        : (tone ??
          (said === t.saved ? "saved" : said === t.unchanged ? "neutral" : "error"));
  // Said where it can be seen: a note under a long form's Save may be below the screen
  // when the person pressed Enter in a field near the top. One that comes once they are in
  // another form's field moves nothing.
  const region = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const at = region.current;
    if (text !== null && at !== null && !isElsewhere(at))
      at.scrollIntoView({ block: "nearest" });
  }, [text]);
  // The status region is on the page before its words: a region inserted already holding
  // them may not be announced. A refusal or a failure is an alert, said at once.
  return (
    <div role="status" ref={region}>
      {said !== null && shown !== null && (
        <p
          className={`secondary ${controls.note} ${shown === "info" ? "" : controls[shown]}`}
          role={shown === "error" || shown === "unknown" ? "alert" : undefined}
          data-over={over || undefined}
        >
          {/* A saved note leads with the done mark, a refusal or a failure with the
              problem's, one that nobody can tell with the attention's, as a badge does: never
              the colour alone. */}
          {shown === "saved" && <ToneIcon tone="done" />}
          {shown === "error" && <ToneIcon tone="problem" />}
          {shown === "unknown" && <ToneIcon tone="attention" />}
          {said}
        </p>
      )}
    </div>
  );
}
