// The page header: the screen's title row, the second row of the office's navy block under
// the header's tabs (header.tsx), its title in their display face at the left and the
// screen's figures in a row at the right (Today's four, Hours' total); then, off the navy,
// the screen's filters and its one action on one row. Red never sits on navy, so the one
// primary action is beneath the title row, not on it.
//
// `action` is the screen's create form: it opens the form beneath the header, and while
// the form is open the button is the secondary "Close", so the form's own submit is the one
// primary. `actions` is what shares its row: a list's filters, at the row's start, or a
// screen's other buttons (Schedule's Copy last week). `above` is what leads to the screen
// and sits on the title row over its title: the tabs of Jobs and Customers, an invoice's
// way back to the list.
import { type ReactNode, useEffect, useRef } from "react";

import controls from "./controls.module.css";
import { useStrings } from "./i18n";

// The create form's id, named by the action's `aria-controls`; one form per screen.
export const CREATE_FORM_ID = "create-form";

// The create form was accepted and is gone, and the focus with it: it goes back to the
// button that opened the form, beside which the screen says what was added.
export const focusCreateAction = () =>
  requestAnimationFrame(() =>
    document.querySelector<HTMLElement>(`[aria-controls="${CREATE_FORM_ID}"]`)?.focus(),
  );

// The create form is open: the focus goes to its first field. The header's button does
// this as it opens the form; a form opened by the address (the command menu's "new"
// actions) does it as it mounts.
export const focusCreateForm = () =>
  requestAnimationFrame(() =>
    document
      .getElementById(CREATE_FORM_ID)
      ?.querySelector<HTMLElement>("input, select, textarea")
      ?.focus(),
  );

type Fact = { label: string; value: string; live?: boolean };

export function PageHeader({
  title,
  above,
  lead,
  badge,
  beside,
  fact,
  facts,
  factPending,
  focusTitle,
  action,
  actions,
}: {
  title: string;
  above?: ReactNode;
  // The sentence that says what the screen holds, on the band under its title: words, or
  // words with a link in them (an invoice's customer and job).
  lead?: ReactNode;
  // The record's status, right after its title on the title's line (a job's, an invoice's).
  badge?: ReactNode;
  // Beside the title from 768 up, under it below: the range or week the screen shows
  // (Hours' weeks, Schedule's steps). Secondary buttons only: red never sits on navy.
  beside?: ReactNode;
  // `live`: the fact changes under the person's own press (Schedule's week), and is said.
  fact?: Fact;
  // A screen with more than one (Today's four), in their order from the left.
  facts?: readonly Fact[];
  // The figures are still being read: their room is held on the title row until they
  // come, one figure's, or as many as a number says.
  factPending?: boolean | number;
  // The page changed under the person (a wrong address): the focus starts at its title.
  focusTitle?: boolean;
  // `held`: the screen's first read is on its way. The button's room is kept, unseen and
  // out of reach, so nothing under it moves when it comes.
  // `quiet`: the screen shows another main button for now (People's card for a person just
  // invited, whose send it is), so this one steps down to a secondary until that is gone.
  action?: {
    label: string;
    open: boolean;
    onToggle: () => void;
    held?: boolean;
    quiet?: boolean;
  };
  actions?: ReactNode;
}) {
  const { t } = useStrings();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (focusTitle === true) heading.current?.focus();
  }, [focusTitle]);
  const shown = facts ?? (fact === undefined ? [] : [fact]);
  const held =
    shown.length > 0 || factPending === undefined || factPending === false
      ? 0
      : factPending === true
        ? 1
        : factPending;
  return (
    <div className={controls.pageHeader}>
      {/* `data-navy`: a status with no tint takes white on it (badge.module.css). */}
      <div className={controls.band} data-navy>
        {above !== undefined && <div className={controls.whole}>{above}</div>}
        <div className={controls.titleRow}>
          <h1
            ref={heading}
            tabIndex={focusTitle === true ? -1 : undefined}
            className={controls.bandTitle}
          >
            {title}
          </h1>
          {badge}
        </div>
        {beside !== undefined && <div className={controls.beside}>{beside}</div>}
        {(shown.length > 0 || held > 0) && (
          <div className={controls.facts}>
            {shown.map((one) => (
              <p
                key={one.label}
                className={controls.fact}
                aria-live={one.live === true ? "polite" : undefined}
              >
                <span className={controls.factLabel}>{one.label}</span>
                <span className={controls.factValue}>{one.value}</span>
              </p>
            ))}
            {/* The figures' room, kept while they are on their way: nothing under the
                title row drops when they come. */}
            {Array.from({ length: held }, (_, i) => (
              <p key={i} className={controls.fact} aria-hidden="true">
                <span className={controls.factLabel}>&nbsp;</span>
                <span className={controls.factValue}>&nbsp;</span>
              </p>
            ))}
          </div>
        )}
        {/* A line of its own, its words at the reading measure. */}
        {lead !== undefined && (
          <div className={controls.whole}>
            <p className={controls.lead}>{lead}</p>
          </div>
        )}
      </div>
      {(action !== undefined || actions !== undefined) && (
        <div className={controls.headerActions}>
          {actions}
          {action !== undefined && (
            <button
              type="button"
              className={`${
                action.open || action.quiet === true
                  ? controls.secondary
                  : controls.primary
              } ${action.held === true ? controls.held : ""}`}
              aria-hidden={action.held === true || undefined}
              inert={action.held === true}
              aria-expanded={action.open}
              aria-controls={CREATE_FORM_ID}
              onClick={() => {
                const opening = !action.open;
                action.onToggle();
                // Opened, the form takes the focus to its first field.
                if (opening) focusCreateForm();
              }}
            >
              {action.open ? t.close : action.label}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
