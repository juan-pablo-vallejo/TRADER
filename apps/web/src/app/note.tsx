// The result note: one `secondary` line beneath the control that caused
// it, announced to a screen reader. "Saved." reads in the done tone, "No change."
// in the second ink, an informational line in ink; anything else is a refusal or a failure, in
// ink after the problem's mark and announced at once.
import { useEffect, useRef } from "react";
import controls from "./controls.module.css";
import { useStrings } from "./i18n";
import { ToneIcon } from "./status-badge";
import { en } from "./i18n/en";
import { es } from "./i18n/es";

type Tone = "saved" | "neutral" | "info" | "error";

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
      : (tone ??
        (said === t.saved ? "saved" : said === t.unchanged ? "neutral" : "error"));
  // Said where it can be seen: a note under a long form's Save may be below the screen
  // when the person pressed Enter in a field near the top.
  const region = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (text !== null) region.current?.scrollIntoView({ block: "nearest" });
  }, [text]);
  // The status region is on the page before its words: a region inserted already holding
  // them may not be announced. A refusal or a failure is an alert, said at once.
  return (
    <div role="status" ref={region}>
      {said !== null && shown !== null && (
        <p
          className={`secondary ${controls.note} ${shown === "info" ? "" : controls[shown]}`}
          role={shown === "error" ? "alert" : undefined}
          data-over={over || undefined}
        >
          {/* A saved note leads with the done mark, a refusal or a failure with the
              problem's, as a badge does: never the colour alone. */}
          {shown === "saved" && <ToneIcon tone="done" />}
          {shown === "error" && <ToneIcon tone="problem" />}
          {said}
        </p>
      )}
    </div>
  );
}
