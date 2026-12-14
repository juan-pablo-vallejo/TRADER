// The page header: the screen's band, as the phone's, on their navy across the top of the
// screen, its title in their display face and its main fact beside it (Today's count on the
// clock, Hours' total); then, off the navy, the screen's actions. Red never sits on navy,
// so the one primary action is beneath the band, not on it.
//
// `action` is the screen's create form: it opens the form beneath the header, and while
// the form is open the button is the secondary "Close", so the form's own submit is the one
// primary. `actions` is for a screen with more than one (Schedule's Copy last week and Add
// shift). `above` is what leads to the screen and sits on the band over its title: the
// tabs of Jobs and Customers, an invoice's way back to the list.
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

export function PageHeader({
  title,
  above,
  lead,
  badge,
  beside,
  fact,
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
  fact?: { label: string; value: string; live?: boolean };
  // The fact is still being read: its room is held on the band until it comes.
  factPending?: boolean;
  // The page changed under the person (a wrong address): the focus starts at its title.
  focusTitle?: boolean;
  // `held`: the screen's first read is on its way. The button's room is kept, unseen and
  // out of reach, so nothing under it moves when it comes.
  action?: { label: string; open: boolean; onToggle: () => void; held?: boolean };
  actions?: ReactNode;
}) {
  const { t } = useStrings();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (focusTitle === true) heading.current?.focus();
  }, [focusTitle]);
  return (
    <div className={controls.pageHeader}>
      <div className={controls.band}>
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
        {lead !== undefined && <p className={controls.lead}>{lead}</p>}
        {fact !== undefined && (
          <p
            className={controls.fact}
            aria-live={fact.live === true ? "polite" : undefined}
          >
            <span className={controls.factLabel}>{fact.label}</span>
            <span className={controls.factValue}>{fact.value}</span>
          </p>
        )}
        {/* The fact's room, kept while its figure is on its way: nothing under the band
            drops when it comes. */}
        {fact === undefined && factPending === true && (
          <p className={controls.fact} aria-hidden="true">
            <span className={controls.factLabel}>&nbsp;</span>
            <span className={controls.factValue}>&nbsp;</span>
          </p>
        )}
      </div>
      {(action !== undefined || actions !== undefined) && (
        <div className={controls.headerActions}>
          {actions}
          {action !== undefined && (
            <button
              type="button"
              className={`${action.open ? controls.secondary : controls.primary} ${
                action.held === true ? controls.held : ""
              }`}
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
