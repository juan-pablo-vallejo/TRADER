// The page header: the screen's title row, the second row of the office's navy block under
// the header's tabs (header.tsx), its title in their display face at the left and the
// screen's figures in a row at the right (Today's four, Hours' total); then, off the navy,
// the sentence that explains the screen, and a strip
// of its filters and its one action. Red never sits on navy, so the one primary action is
// beneath the title row, not on it.
//
// The title row has two heights from 768 px up, one more line where something leads to the
// screen, and neither depends on what has been read. The strip stays in view under the header
// while the list scrolls, so it is a child of the page itself, beside this header: a sticky
// box never leaves its parent.
//
// `action` opens the screen's create form in the side panel; below 768 px it stands in the bar
// at the window's foot (foot-bar.tsx). `actions` is what shares its row: a list's filters, at
// the row's start, or a screen's other buttons (Schedule's Copy last week). `above` is what
// leads to the screen and sits on the title row over its title: a job's and an invoice's way
// back to its list. `titles` stands in the title's place where two lists share the band
// (jobs-titles.tsx). `under` is whose record it is, a link close under the title (a job's
// customer, an invoice's customer and job).
import { type ReactNode, useEffect, useLayoutEffect, useRef } from "react";

import controls from "./controls.module.css";
import { FootBar } from "./foot-bar";

type Fact = {
  label: string;
  // Words, or words that lead to what they count (Today's Owed). More than one stand one under
  // the other: money in two currencies, never added.
  value: ReactNode | readonly string[];
  live?: boolean;
  words?: boolean;
  awaited?: boolean;
};

const valuesOf = (value: Fact["value"]): readonly ReactNode[] =>
  Array.isArray(value) ? value : [value];

// A figure on its way: its line as it will be, and after a moment a bar in it (theme.css,
// `[data-bar]`).
const Awaited = ({ bar = true }: { bar?: boolean }) => (
  <span className={`${controls.factValue} ${controls.factAwaited}`} aria-hidden="true">
    &nbsp;
    {bar && <span data-bar />}
  </span>
);

// The strip as it stands, told to the page and not drawn again for it: how tall it is (its
// words may take a second line), which is where the columns' names stop under it
// (shell.module.css, `--strip-now`), and whether the list is going under it, which is when
// it shows its hairline (controls.module.css, `data-pinned`).
function useStrip(drawn: boolean) {
  const strip = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const row = strip.current;
    const page = row?.parentElement;
    if (row === null || page === null || page === undefined) return;
    const sized = new ResizeObserver(() =>
      page.style.setProperty("--strip-now", `${row.offsetHeight}px`),
    );
    sized.observe(row);
    const moved = () => {
      const { position, top } = getComputedStyle(row);
      row.toggleAttribute(
        "data-pinned",
        position === "sticky" && row.getBoundingClientRect().top <= parseFloat(top),
      );
    };
    moved();
    window.addEventListener("scroll", moved, { passive: true });
    window.addEventListener("resize", moved);
    return () => {
      sized.disconnect();
      page.style.removeProperty("--strip-now");
      window.removeEventListener("scroll", moved);
      window.removeEventListener("resize", moved);
    };
  }, [drawn]);
  return strip;
}

export function PageHeader({
  title,
  record = false,
  titles,
  above,
  lead,
  badge,
  under,
  beside,
  fact,
  facts,
  factPending,
  factFailed,
  factOnTitle,
  factsNarrow,
  factsSmall,
  focusTitle,
  action,
  actions,
}: {
  // None while a record is still being read: the title row keeps its height under the way back.
  title?: string;
  // The title is what a record is called by its number (Invoice 4), or a draft with none: set
  // in the office's own face, as a figure is, and not in the display face.
  record?: boolean;
  // The heading and the link beside it, where the band has two titles.
  titles?: ReactNode;
  above?: ReactNode;
  // The sentence that says what the screen holds, right under the title row.
  lead?: ReactNode;
  // The record's status, right after its title on the title's line (a job's, and an
  // invoice's while it is overdue).
  badge?: ReactNode;
  under?: ReactNode;
  // Beside the title from 768 up, under it below: the range or week the screen shows
  // (Hours' weeks, Schedule's steps), or words behind its figure (Invoices'). Secondary
  // buttons only: red never sits on navy.
  beside?: ReactNode;
  // `live`: the fact changes under the person's own press (Schedule's week, Hours' dates),
  // and is said. `awaited`: its figure is still on its way, so its name is seen at once, and
  // both are said when that stands, one time.
  // `words`: it is made of words, longer than any figure (the week's two dates).
  fact?: Fact;
  // A screen with more than one (Today's four), in their order from the left.
  facts?: readonly Fact[];
  // The figures are still being read: their room is held on the title row until they
  // come, one figure's, or as many as a number says.
  factPending?: boolean | number;
  // They did not come: their room stays, and no bar in it says that they are on their way.
  factFailed?: boolean;
  // Its one figure is short, and so is the title: they share a line in a narrow window too.
  factOnTitle?: boolean;
  // The figures stand on the band in a narrow window alone: from 768 px up the page has them
  // beside what they are of (an invoice's).
  factsNarrow?: boolean;
  // They are amounts and days, long ones: a step smaller in a narrow window, where three
  // then share a line.
  factsSmall?: boolean;
  // The page changed under the person (a wrong address): the focus starts at its title.
  focusTitle?: boolean;
  // It stands from the first frame: pressed before the list is read, its form opens as soon
  // as it is. `held`: the list could not be read, so there is nothing to add to: the button's
  // room is kept, unseen and out of reach.
  // `opens`: what it opens, where the focus goes back when the address opened the panel
  // (side-panel.tsx, `opensFrom`).
  action?: { label: string; opens: string; onOpen: () => void; held?: boolean };
  actions?: ReactNode;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (focusTitle === true) heading.current?.focus();
  }, [focusTitle]);
  const strip = action !== undefined || actions !== undefined;
  const row = useStrip(strip);
  const shown = facts ?? (fact === undefined ? [] : [fact]);
  const held =
    shown.length > 0 || factPending === undefined || factPending === false
      ? 0
      : factPending === true
        ? 1
        : factPending;
  return (
    <>
      <div className={controls.pageHeader}>
        {/* `data-navy`: a status with no tint takes white on it (badge.module.css). */}
        <div className={controls.band} data-navy>
          {above !== undefined && <div className={controls.way}>{above}</div>}
          <div className={controls.line}>
            {titles}
            {title !== undefined && (
              <div className={controls.titled}>
                <div className={controls.titleRow}>
                  <h1
                    ref={heading}
                    tabIndex={focusTitle === true ? -1 : undefined}
                    className={`${controls.bandTitle} ${record ? controls.recordTitle : ""}`}
                  >
                    {title}
                  </h1>
                  {badge}
                </div>
                {under !== undefined && (
                  <p className={`secondary ${controls.under}`}>{under}</p>
                )}
              </div>
            )}
            {beside !== undefined && <div className={controls.beside}>{beside}</div>}
            {(shown.length > 0 || held > 0) && (
              <div
                className={`${controls.facts} ${factOnTitle === true ? controls.onTitle : ""} ${factsNarrow === true ? controls.narrowFacts : ""} ${factsSmall === true ? controls.smallFacts : ""}`}
              >
                {shown.map((one, i) => (
                  <p
                    key={i}
                    className={controls.fact}
                    aria-live={one.live === true ? "polite" : undefined}
                  >
                    <span
                      className={controls.factLabel}
                      aria-hidden={one.awaited || undefined}
                    >
                      {one.label}
                    </span>
                    {one.awaited === true ? (
                      <Awaited />
                    ) : (
                      valuesOf(one.value).map((value, at, all) => (
                        <span
                          key={at}
                          className={`${controls.factValue} ${one.words === true ? controls.words : ""} ${all.length > 1 ? controls.several : ""}`}
                        >
                          {value}
                        </span>
                      ))
                    )}
                  </p>
                ))}
                {/* The figures' room, kept while they are on their way, with a bar for each:
                    nothing beside them moves when they come. */}
                {Array.from({ length: held }, (_, i) => (
                  <p key={i} className={controls.fact} aria-hidden="true">
                    <span className={controls.factLabel}>&nbsp;</span>
                    <Awaited bar={factFailed !== true} />
                  </p>
                ))}
              </div>
            )}
          </div>
        </div>
        {lead !== undefined && (
          <div className={`secondary ${controls.lead}`}>
            <p>{lead}</p>
          </div>
        )}
      </div>
      {strip && (
        // `data-strip`: the page counts it among what stays in view (shell.module.css).
        <div ref={row} className={controls.strip} data-strip>
          {actions}
          {action !== undefined && (
            <FootBar>
              <button
                type="button"
                className={`${controls.primary} ${action.held === true ? controls.held : ""}`}
                aria-hidden={action.held === true || undefined}
                inert={action.held === true}
                data-opens={action.opens}
                onClick={action.onOpen}
              >
                {action.label}
              </button>
            </FootBar>
          )}
        </div>
      )}
    </>
  );
}
