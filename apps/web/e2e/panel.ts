// The side panel (side-panel.tsx) as the harness finds and works it, in one place for the
// catalogue (screens.ts, states.ts) and the films (motion.shots.ts). It stands beside its list
// in a wide window, over the page in a narrower one, and may fill a phone's: at every width it
// is the open dialog that holds the button marked `data-close`, whatever that button is
// called. The command menu is a dialog of its own, without one (`commandMenu`).
//
// A panel's buttons stand in its foot, outside the form they send; what they were answered,
// and every question, stand there too.
import type { Locator, Page } from "@playwright/test";

const CLOSE = "[data-close]";
export const PANEL = `dialog[open]:has(${CLOSE})`;
export const PANEL_BODY = `${PANEL} > [class*="side-panel_body__"]`;

export const panel = (page: Page): Locator => page.locator(PANEL);
export const foot = (page: Page): Locator =>
  panel(page).locator('> [class*="side-panel_foot__"]');

// The button that sends the open form; and the foot's first, which is the act of a panel with
// no form, or the answer that does what a question asks.
export const submit = (page: Page): Locator =>
  foot(page).locator('button[type="submit"]').filter({ visible: true });
export const footAct = (page: Page): Locator =>
  foot(page).getByRole("button").filter({ visible: true }).first();

// Closed as a person closes it, by its Close or its way back.
export const closePanel = (page: Page): Promise<void> =>
  panel(page).locator(CLOSE).click();

// The question about something typed and not saved, whatever was pressed to leave.
export const unsavedAsked = (page: Page, keep: string): Promise<void> =>
  foot(page).getByRole("button", { name: keep, exact: true }).waitFor();

export const commandMenu = (page: Page): Locator =>
  page.locator("dialog[data-command][open]");

// An act that asks before it is done (row-editor.tsx, DestructiveAction): pressed, its
// question is a group of the same name, in the panel's foot, or in the button's place on a
// page.
export const askedOf = async (within: Locator, label: string): Promise<Locator> => {
  await within.getByRole("button", { name: label, exact: true }).click();
  const question = within.getByRole("group", { name: label, exact: true });
  await question.waitFor();
  return question;
};
// The question answered: its first button does it.
export const confirmed = async (within: Locator, label: string): Promise<void> =>
  (await askedOf(within, label)).getByRole("button").first().click();
// The act's button, to be pressed again: it stands off until the page has read what changed.
export const offered = (within: Locator, label: string): Promise<void> =>
  within.getByRole("button", { name: label, exact: true, disabled: false }).waitFor();
