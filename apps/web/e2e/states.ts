// The states of the office that its pages at rest do not show (screens.ts takes them in): a
// filter that leaves nothing, a question before an act, a refusal, an answer that never came,
// a morning with people at work. Each is reached by itself, whatever ran before it.
//
// None of them writes. What a state needs is either in the demo, or in the companies the
// preparation fills (look-rows.ts), or said in the server's place (network.ts); a question is
// asked and left unanswered. One that presses a button the server would hear is signed in as
// one of those companies' people, so no deployed office is ever asked for it.
//
// None goes by the day of the week either. The demo plans Monday to Friday, so a page that
// reads today is opened as one of those people, whose rows are of the day of the run.
import type { Locator, Page } from "@playwright/test";
import type { AppRouter } from "@trader/api";
import { addDays, dayIn, instantNear, mondayOf } from "@trader/api/contract";
import type { inferRouterOutputs } from "@trpc/server";

import type { Catalog } from "../src/app/i18n/en";
import { go, toHead } from "./go";
import { CUSTOMER, INVOICE, JOB, NOBODYS, PERSON, SHIFT } from "./look-ids";
import type { Gives } from "./network";
import {
  askedOf,
  closePanel,
  commandMenu,
  confirmed,
  foot,
  footAct,
  offered,
  panel,
  submit,
  unsavedAsked,
} from "./panel";
import type { As, Entry } from "./screens";

type Outputs = inferRouterOutputs<AppRouter>;
type Preview = Outputs["shift"]["copyPreview"];
type Job = Omit<Outputs["job"]["list"][number], "hours">;
type Lookup = Extract<Outputs["job"]["create"], { result: "created" }>["lookup"];
type Invoice = Outputs["invoice"]["read"];
type Person = Outputs["people"]["list"][number];
type Pulled = Outputs["sync"]["pull"];

const main = (page: Page) => page.getByRole("main");

// An entry of this list: an office page, looked at twice by the gates. Once `open` is done
// nothing on it waits any more, but for an answer that never comes, and the window is back at
// its head.
const state = (
  name: string,
  path: string,
  as: As,
  { open, ...rest }: Omit<Entry, "name" | "area" | "path" | "as"> = {},
): Entry => ({
  name,
  area: "office",
  path,
  as,
  twice: true,
  ...rest,
  ...(open !== undefined && {
    open: async (page: Page, t: Catalog) => {
      await open(page, t);
      if (rest.held === undefined)
        await page.waitForFunction(
          () => document.querySelector('[aria-busy="true"]') === null,
        );
      await toHead(page);
    },
  }),
});

// The command menu, with something typed.
const searched = async (page: Page, words: string) => {
  await page.keyboard.press("Control+k");
  await commandMenu(page).getByRole("combobox").fill(words);
};

// A list read again behind the rows on screen: the clock moves past the 30 s it stays fresh,
// and the tab is shown again.
const readAgain = async (page: Page) => {
  await page.evaluate(() => {
    const now = Date.now;
    Date.now = () => now() + 60_000;
    window.dispatchEvent(new Event("visibilitychange"));
  });
  await page.locator("[data-refresh-failed]").first().waitFor();
};

const SHELL: Entry[] = [
  state("shell-nav-open-worker", "/today", "on-break", {
    narrowOnly: true,
    open: (page) => page.locator('nav button[aria-controls="office-nav"]').click(),
  }),
  state("shell-account-worker", "/today", "on-break", {
    open: (page) => page.locator("header details summary").click(),
  }),
  state("shell-command-worker", "/today", "on-break", {
    open: async (page) => {
      await page.keyboard.press("Control+k");
      await commandMenu(page).waitFor();
    },
  }),
  state("shell-command-results", "/settings", "admin", {
    open: async (page) => {
      await searched(page, "whit");
      await commandMenu(page).getByRole("option").first().waitFor();
    },
  }),
  state("shell-command-none", "/settings", "admin", {
    open: async (page, t) => {
      await searched(page, "zzzz");
      await commandMenu(page).getByText(t.command.none).waitFor();
    },
  }),
  state("shell-command-loading", "/settings", "admin", {
    held: "customer.list",
    open: async (page, t) => {
      await searched(page, "zzzz");
      await commandMenu(page).getByRole("status", { name: t.loadingRows }).waitFor();
    },
  }),
  // The lists it looks through did not load: it says so, and not that nothing has the name.
  state("shell-command-failure", "/settings", "admin", {
    cut: "customer.list",
    open: async (page, t) => {
      await searched(page, "whit");
      await commandMenu(page).getByText(t.command.unread).waitFor();
    },
  }),
  // The person's own record did not load: no name in the header, and no role known.
  state("shell-no-person", "/today", "busy", {
    unread: true,
    cut: "me.get",
    open: (page, t) => main(page).getByRole("heading", { name: t.nav.today }).waitFor(),
  }),
  // What the API refuses a worker, seen where the office did not know them for one.
  state("shell-admins-only", "/people", "worker", {
    unread: true,
    cut: "me.get",
    status: 403,
    // The list is first asked together with who they are, and lost with it; then alone.
    open: async (page, t) => {
      await main(page).getByRole("button", { name: t.tryAgain }).click();
      await main(page).getByText(t.adminsOnly).waitFor();
    },
  }),
  state("shell-page-error", "/people", "admin", { state: "throws" }),
];

// Three weeks of a worker's hours, on a Wednesday, whatever day the run is made: a pull goes
// back to a Thursday then, so the first of them is there in part, and has no sum. The day is
// next week's Wednesday, at the hour it is.
const DAY_MS = 86_400_000;
const wednesday = (now: Date, zone: string) => {
  const today = dayIn(now, zone);
  const day = addDays(mondayOf(today), 9);
  return { day, ahead: Date.parse(day) - Date.parse(today) };
};
const threeWeeks = (_: unknown, said: Pulled): Pulled => {
  const zone = said.company.timezone;
  const { day, ahead } = wednesday(said.serverNow, zone);
  const id = (n: number) =>
    `019a4a00-0000-7000-8000-0000000f${String(n).padStart(4, "0")}`;
  const sessions = [-13, -12, -9, -8, -7, -6, -5, -2, -1].map((back, n) => {
    const workDate = addDays(day, back);
    const startedAt = instantNear(workDate, "07:00", zone);
    return {
      rootEventId: id(n),
      jobId: JOB.elm,
      workDate,
      startedAt,
      endedAt: new Date(startedAt.getTime() + (8 * DAY_MS) / 24),
      state: "ended" as const,
      workedMs: (7.5 * DAY_MS) / 24,
      breakMs: (0.5 * DAY_MS) / 24,
      voided: false,
    };
  });
  const last = sessions.at(-1)!;
  return {
    ...said,
    serverNow: new Date(said.serverNow.getTime() + ahead),
    shifts: said.shifts
      .slice(0, 1)
      .flatMap((shift) =>
        [0, 1, 2].map((n) => ({ ...shift, id: id(100 + n), workDate: addDays(day, n) })),
      ),
    sessions,
    events: [
      {
        id: last.rootEventId,
        type: "started",
        jobId: last.jobId,
        clientTimestamp: last.startedAt,
        serverTimestamp: last.startedAt,
        clockSkewed: false,
        correctsEventId: null,
        voidsEventId: null,
        flags: ["location"],
      },
    ],
  };
};

const TODAY: Entry[] = [
  state("today-busy", "/today", "busy"),
  state("today-clear", "/today", "quiet"),
  state("today-more", "/today", "crowded"),
  state("today-refresh-failed", "/today", "busy", {
    cut: "overview.today",
    open: readAgain,
  }),
  state("worker-today-working", "/today", "on-clock"),
  state("worker-today-break", "/today", "on-break"),
  state("worker-today-left-open", "/today", "left-open"),
  state("worker-today-over", "/today", "day-over"),
  state("worker-week-none", "/week", "no-hours"),
  state("worker-week-open", "/week", "left-open"),
  state("worker-week-sessions", "/week", "day-over"),
  // Three days planned, two whole weeks with their sums, and the part of one.
  state("worker-week-part", "/settings", "on-clock", {
    gives: { "sync.pull": threeWeeks },
    open: async (page, t) => {
      const zone = await page.evaluate(
        () => Intl.DateTimeFormat().resolvedOptions().timeZone,
      );
      await page.evaluate((ahead) => {
        const now = Date.now;
        Date.now = () => now() + ahead;
      }, wednesday(new Date(), zone).ahead);
      await page.locator('nav a[href="/week"]').dispatchEvent("click", { detail: 1 });
      await main(page).getByText(t.worker.partOfWeek).waitFor();
    },
  }),
  // Every page of a worker's reads their snapshot, so no move meets a first load or a failed
  // one: the page is opened in it.
  ...["today", "week"].flatMap((s) => [
    state(`worker-${s}-first-load`, `/${s}`, "on-break", {
      unread: true,
      held: "sync.pull",
      open: (page, t) =>
        main(page).getByRole("status", { name: t.loadingRows }).waitFor(),
    }),
    state(`worker-${s}-failure`, `/${s}`, "on-break", {
      unread: true,
      cut: "sync.pull",
      open: (page, t) => main(page).getByText(t.loadFailed).waitFor(),
    }),
  ]),
  // Added with a number alone: the office changes a name and a number, and gives an email.
  state("worker-me-no-email", "/settings", "on-clock", {
    unread: true,
    gives: { "me.get": (_, said) => ({ ...said, email: null }) },
    open: (page, t) => main(page).getByText(t.worker.officeChangesNoEmail).waitFor(),
  }),
];

// The day it is for the person signed in: their browser sits in their company's zone.
const today = (page: Page) => page.evaluate(() => new Date().toLocaleDateString("en-CA"));

// A shift's panel, by its card.
const shiftPanel = async (page: Page, shiftId: string) => {
  await main(page).locator(`[data-shift="${shiftId}"]`).click();
  await panel(page).waitFor();
};
// Under 1,024 px the two dates of Hours stand behind Other dates.
const datesOpen = async (page: Page, t: Catalog) => {
  if (page.viewportSize()!.width < 1024)
    await page.getByRole("button", { name: t.week.otherDates }).click();
  await page.locator("#hours-from").waitFor();
};
const dates = async (page: Page, t: Catalog, from: string, to: string) => {
  await datesOpen(page, t);
  await page.locator("#hours-from").fill(from);
  await page.locator("#hours-to").fill(to);
  await page.getByRole("button", { name: t.week.show }).click();
  await page.getByText(t.hoursRange).waitFor();
};
// Add shift, open: the person chosen, the jobsite where one is given (a person with a shift
// behind them has theirs filled in), and the days ticked, by their place in the week.
const shiftForm = async (
  page: Page,
  { who, job, days }: { who: string; job?: string; days: number[] },
) => {
  const form = panel(page).locator("form");
  await form.locator("select").first().selectOption(who);
  if (job !== undefined) await form.locator("select").nth(1).selectOption(job);
  for (const day of days) await form.getByRole("checkbox").nth(day).check();
  return submit(page);
};
// Iris's shift saved with another end, and what the server says of it.
export const IRIS_LATER: Gives = {
  "shift.update": () => ({ result: "updated" }),
  "shift.week": (_, said) => ({
    ...said,
    shifts: said.shifts.map((shift) =>
      shift.id === SHIFT.iris ? { ...shift, expectedEnd: "21:00" } : shift,
    ),
  }),
};
export const laterEnd = async (page: Page) => {
  await shiftPanel(page, SHIFT.iris);
  await panel(page).locator('input[type="time"]').last().fill("21:00");
  await submit(page).click();
  await panel(page).waitFor({ state: "detached" });
};
const copyPanel = async (page: Page, t: Catalog) => {
  // The button is off while the week asked for is on its way.
  await page.getByRole("button", { name: t.schedule.copyLastWeek }).first().click();
  await panel(page).waitFor();
};
// The copy into the week after next pressed: next week's shifts are there to be copied, and
// it holds none.
const copyPressed = async (page: Page, t: Catalog, answer: string) => {
  const { nextWeek } = t.schedule;
  await page.getByRole("button", { name: nextWeek }).click();
  await page.getByRole("button", { name: nextWeek }).click();
  await copyPanel(page, t);
  await panel(page).getByRole("listitem").first().waitFor();
  await footAct(page).click();
  await panel(page).getByText(answer).waitFor();
};
// Next week's copy, being undone.
// The words for a copy of any number of shifts.
const anyCount = (words: (n: number) => string) =>
  new RegExp(words(2).replace("2", String.raw`\d+`));
const copyUndone = async (page: Page, t: Catalog) => {
  await page.getByRole("button", { name: t.schedule.nextWeek }).click();
  await copyPanel(page, t);
  const undo = anyCount(t.schedule.undoCopy);
  await panel(page).getByRole("button", { name: undo }).last().click();
  await foot(page).getByRole("group").waitFor();
};

// The server's own refusal, said in its place: Rosa's shift of today stood in the way, for the
// hours the two would share.
const overlaps = (shiftId: string, start: string, end: string) => ({
  result: "rejected" as const,
  code: "schedule" as const,
  issues: [
    {
      code: "overlap" as const,
      shiftIds: [shiftId, SHIFT.rosa] as [string, string],
      start,
      end,
    },
  ],
});
// Iris's shift removed, and the message that offers to undo it.
export const IRIS_REMOVED: Gives = {
  "shift.remove": () => ({ result: "removed" }),
  "shift.week": (_, said) => ({
    ...said,
    shifts: said.shifts.filter((shift) => shift.id !== SHIFT.iris),
  }),
};
export const removed = async (page: Page, t: Catalog): Promise<Locator> => {
  await shiftPanel(page, SHIFT.iris);
  await panel(page).getByRole("button", { name: t.schedule.remove }).click();
  const undo = page
    .locator("[data-toast]")
    .getByRole("button", { name: t.schedule.undo });
  await undo.waitFor();
  return undo;
};
// And the undo of it pressed.
const removedAndUndone = async (page: Page, t: Catalog) => {
  const toast = page.locator("[data-toast]");
  await (await removed(page, t)).click();
  await toast
    .getByRole("button", { name: t.schedule.undo })
    .waitFor({ state: "detached" });
};

const SCHEDULE: Entry[] = [
  state("schedule-busy", "/schedule", "busy"),
  state("schedule-one-person", `/schedule?who=${PERSON.rosa}`, "busy"),
  state("schedule-week-loading", "/schedule", "admin", {
    held: "shift.week",
    open: async (page, t) => {
      await page.getByRole("button", { name: t.schedule.nextWeek }).click();
      await main(page).locator("[data-bar]").first().waitFor();
    },
  }),
  // A shift of the week's last days, beside whose panel the week has moved over.
  state("schedule-week-moved", "/schedule", "busy", {
    widths: [1024],
    open: async (page) => {
      const cards = main(page).locator("[data-shift]").filter({ visible: true });
      await cards.last().click();
      await panel(page).waitFor();
    },
  }),

  // Add shift.
  state("schedule-shift-no-day", "/schedule?do=shift", "busy", {
    open: async (page, t) => {
      await (await shiftForm(page, { who: PERSON.rosa, days: [] })).click();
      await panel(page).getByText(t.schedule.pickDay).waitFor();
    },
  }),
  state("schedule-shift-overlap", "/schedule?do=shift", "busy", {
    open: async (page, t) => {
      await shiftForm(page, { who: PERSON.rosa, days: [0] });
      const { overlapsHeading } = t.schedule;
      await panel(page)
        .getByRole("region", { name: overlapsHeading })
        .scrollIntoViewIfNeeded();
    },
  }),
  // Two days asked for: somebody else has just planned that person on the second.
  state("schedule-shift-day-refused", "/schedule?do=shift", "busy", {
    gives: {
      "shift.create": ({ days }) => ({
        result: "planned",
        days: days.map(({ id, workDate }, n) =>
          n === 0
            ? { id, workDate, result: "created" }
            : { id, workDate, ...overlaps(id, "07:00", "15:30") },
        ),
      }),
    },
    open: async (page) => {
      const asked = { who: PERSON.abel, job: JOB.elm, days: [5, 6] };
      await (await shiftForm(page, asked)).click();
      await panel(page).locator('input[aria-invalid="true"]').waitFor();
    },
  }),
  state("schedule-shift-lost", "/schedule?do=shift", "busy", {
    cut: "shift.create",
    open: async (page, t) => {
      await (
        await shiftForm(page, { who: PERSON.abel, job: JOB.elm, days: [5] })
      ).click();
      await panel(page).getByText(t.requestFailed).waitFor();
    },
  }),

  // Iris's shift given to Rosa, who still works when it starts.
  state("schedule-edit-overlap", "/schedule", "busy", {
    open: async (page, t) => {
      await shiftPanel(page, SHIFT.iris);
      await panel(page).locator("select").first().selectOption(PERSON.rosa);
      const { overlapsHeading } = t.schedule;
      await panel(page).getByRole("region", { name: overlapsHeading }).waitFor();
    },
  }),

  // Saved, and no answer yet: its card is marked, and the message says that it is on its way.
  state("schedule-saving", "/schedule", "busy", {
    held: "shift.update",
    open: async (page, t) => {
      await laterEnd(page);
      await page.locator("[data-toast]").getByText(t.schedule.saving).waitFor();
    },
  }),
  // No answer at all: said, with the way to open it again as it was typed.
  state("schedule-save-lost", "/schedule", "busy", {
    cut: "shift.update",
    open: async (page, t) => {
      await laterEnd(page);
      await page
        .locator("[data-toast]")
        .getByRole("button", { name: t.schedule.openAgain })
        .waitFor();
    },
  }),

  // A shift someone has clocked in on: under way, then over.
  state("schedule-shift-started", "/schedule", "busy", {
    open: (page) => shiftPanel(page, SHIFT.rosa),
  }),
  state("schedule-shift-over", "/schedule", "busy", {
    open: async (page, t) => {
      await shiftPanel(page, SHIFT.paul);
      await panel(page).getByText(t.schedule.moveNotNow).waitFor();
    },
  }),
  state("schedule-end-early-asked", "/schedule", "busy", {
    open: async (page, t) => {
      await shiftPanel(page, SHIFT.rosa);
      await askedOf(panel(page), t.schedule.endEarly);
    },
  }),
  state("schedule-end-early-refused", "/schedule", "busy", {
    open: async (page, t) => {
      await shiftPanel(page, SHIFT.rosa);
      await panel(page).locator('input[type="time"]').fill("18:30");
      await panel(page).getByText(t.schedule.notEarlier).waitFor();
    },
  }),
  state("schedule-move-asked", "/schedule", "busy", {
    open: async (page, t) => {
      await shiftPanel(page, SHIFT.rosa);
      await panel(page).locator("select").selectOption(JOB.lofts);
      await askedOf(panel(page), t.schedule.move);
    },
  }),

  // Copy last week: into a week with room, a copy already made, and one already worked on.
  state("schedule-copy-next", "/schedule", "admin", {
    open: async (page, t) => {
      await page.getByRole("button", { name: t.schedule.nextWeek }).click();
      await copyPanel(page, t);
    },
  }),
  state("schedule-copy-undo-asked", "/schedule", "busy", {
    open: copyUndone,
  }),
  state("schedule-copy-undo-refused", "/schedule", "busy", {
    gives: {
      "shift.copyUndo": () => ({
        result: "rejected",
        code: "locked",
        shiftId: SHIFT.iris,
      }),
    },
    open: async (page, t) => {
      await copyUndone(page, t);
      await panel(page).getByRole("group").getByRole("button").first().click();
      await panel(page).getByText(anyCount(t.schedule.undoLocked)).waitFor();
    },
  }),
  state("schedule-copy-locked", "/schedule", "busy", { open: copyPanel }),
  // The week copied from changed as the panel stood open: one shift fewer than it said.
  state("schedule-copy-stale", "/schedule", "busy", {
    gives: (() => {
      let shown: Preview | undefined;
      return {
        "shift.copyPreview": (_, said) => (shown = said),
        "shift.copyConfirm": ({ weekStart }) => ({
          result: "stale",
          preview: {
            ...(shown ?? { weekStart, sourceWeekStart: weekStart, leftOut: [] }),
            create: shown?.create.slice(1) ?? [],
            fingerprint: "0".repeat(64),
          },
        }),
      };
    })(),
    open: (page, t) => copyPressed(page, t, t.schedule.copyStale),
  }),
  state("schedule-copy-lost", "/schedule", "busy", {
    cut: "shift.copyConfirm",
    open: (page, t) => copyPressed(page, t, t.schedule.copyFailed),
  }),

  // What the toast says once a change is done, undone or not.
  state("schedule-toast-undone", "/schedule", "busy", {
    gives: {
      "shift.remove": () => ({ result: "removed" }),
      "shift.create": ({ days }) => ({
        result: "planned",
        days: days.map((day) => ({ ...day, result: "created" })),
      }),
    },
    open: async (page, t) => {
      await removedAndUndone(page, t);
      await page.getByText(t.schedule.undoneChange).waitFor();
    },
  }),
  state("schedule-toast-undo-refused", "/schedule", "busy", {
    gives: {
      "shift.remove": () => ({ result: "removed" }),
      "shift.create": ({ days }) => ({
        result: "planned",
        days: days.map((day) => ({ ...day, ...overlaps(day.id, "16:00", "17:00") })),
      }),
      "shift.week": (_, said) => ({
        ...said,
        shifts: said.shifts.filter((shift) => shift.id !== SHIFT.iris),
      }),
    },
    open: removedAndUndone,
  }),
  // Another shift opened while Undo is still offered: it comes along, over the panel. The
  // pointer on it holds it.
  state("schedule-toast-over-panel", "/schedule", "busy", {
    gives: IRIS_REMOVED,
    open: async (page, t) => {
      await removed(page, t);
      await shiftPanel(page, SHIFT.rosa);
      await page.locator("[data-toast]").hover();
    },
  }),
  // Done, and nothing to undo: it only says so.
  state("schedule-toast-done", "/schedule", "busy", {
    gives: {
      "shift.endEarly": () => ({ result: "updated" }),
      "shift.week": (_, said) => ({
        ...said,
        shifts: said.shifts.map((shift) =>
          shift.id === SHIFT.rosa ? { ...shift, expectedEnd: "15:00" } : shift,
        ),
      }),
    },
    open: async (page, t) => {
      await shiftPanel(page, SHIFT.rosa);
      await panel(page).locator('input[type="time"]').fill("15:00");
      await confirmed(panel(page), t.schedule.endEarly);
      await page.getByText(t.schedule.endedEarly).waitFor();
    },
  }),
];

// A person's day, opened by its address: today, or so many days back, in that day's week.
const dayAsked = async (page: Page, who: string, back = 0) => {
  const now = await today(page);
  const day = addDays(now, -back);
  const range = mondayOf(day) === mondayOf(now) ? "this" : "last";
  await go(page, `/hours?range=${range}&who=${who}&day=${day}`);
};
const dayPanel = async (page: Page, who: string, back?: number) => {
  await dayAsked(page, who, back);
  await panel(page).getByRole("region").first().waitFor();
};
// One of its sessions being corrected, by its place in the day.
const correction = async (page: Page, nth: number) => {
  // In the day itself: the one in the foot adds missing hours.
  const editors = panel(page).getByRole("region").locator('[id^="correct-toggle-"]');
  await editors.nth(nth).click();
  const form = panel(page).locator('form[id^="correct-"]');
  await form.waitFor();
  return form;
};
// The first session of Paul's day with another start typed, and saved.
export const corrected = async (page: Page) => {
  await dayPanel(page, PERSON.paul);
  const form = await correction(page, 0);
  await form
    .locator('input[type="datetime-local"]')
    .first()
    .fill(`${await today(page)}T05:10`);
};
const saved = async (page: Page) => {
  await corrected(page);
  await submit(page).click();
};

// Another start for that session, put in by somebody else each time one is saved here: the
// correction is refused, and the day read again has theirs.
const movedUnder = (): Gives => {
  let times = 0;
  return {
    "labor.correct": () => {
      times += 1;
      return { result: "rejected", code: "correction_stale" };
    },
    "labor.ledger": (_, said) => ({
      ...said,
      sessions: said.sessions.map((session, n) => {
        const start = session.events.find((e) => e.type === "started");
        if (n > 0 || start === undefined || times === 0) return session;
        const theirs = {
          ...start,
          id: `${NOBODYS.slice(0, -2)}${String(times).padStart(2, "0")}`,
          correctsEventId: start.id,
          clientTimestamp: new Date(start.clientTimestamp.getTime() + 180_000),
        };
        const events = session.events.map((e) =>
          e === start ? { ...e, effect: "superseded" as const } : e,
        );
        return { ...session, events: [...events, theirs] };
      }),
    }),
  };
};

const HOURS: Entry[] = [
  // From 1,200 px a second column stands beside the week, at rest or with a day in it; under
  // that a day stands over the week, which has moved over to show the day's own column.
  state("hours-busy", "/hours", "busy", { widths: [1024, 1200] }),
  state("hours-one-person", `/hours?range=last&person=${PERSON.rosa}`, "busy"),
  state("hours-dates-refused", "/hours", "admin", {
    open: (page, t) => dates(page, t, "2026-01-01", "2026-03-31"),
  }),
  state("hours-dates-backward", "/hours", "admin", {
    open: (page, t) => dates(page, t, "2026-01-31", "2026-01-01"),
  }),
  state("hours-dates-open", "/hours", "busy", { narrowOnly: true, open: datesOpen }),
  state("hours-dates-none", "/hours?range=dates&from=2020-01-06&to=2020-01-19", "admin"),
  state("hours-none-flagged", "/hours?range=last&flagged=1", "quiet", { widths: [1200] }),
  // Another week, its figures still on their way.
  state("hours-week-loading", "/hours", "admin", {
    held: "labor.hours",
    widths: [1200],
    open: async (page, t) => {
      await page.getByRole("button", { name: t.schedule.previousWeek }).click();
      await main(page).locator("[data-bar]").first().waitFor();
    },
  }),
  // The last day of a past week, with no hours: at 1,024 px the week moves over the furthest.
  state("hours-week-moved", "/hours?range=last", "admin", {
    widths: [1024],
    open: async (page) => {
      const row = main(page).locator("tbody tr[data-row]").first();
      await row.getByRole("button").last().click();
      await panel(page).getByRole("region").first().waitFor();
    },
  }),
  // Still on the clock since yesterday: its place among the days that ask, and two arrows.
  state("hours-day-asks", "/hours", "busy", {
    widths: [1024, 1200],
    open: (page) => dayPanel(page, PERSON.grace, 1),
  }),
  state("hours-day-loading", "/hours", "busy", {
    held: "labor.ledger",
    open: async (page, t) => {
      await dayAsked(page, PERSON.paul);
      await panel(page).getByRole("status", { name: t.loadingRows }).waitFor();
    },
  }),
  state("hours-day-failure", "/hours", "busy", {
    cut: "labor.ledger",
    open: async (page, t) => {
      await dayAsked(page, PERSON.paul);
      await panel(page).getByText(t.loadFailed).waitFor();
    },
  }),

  // A day's hours put right.
  state("hours-day-correct", "/hours", "busy", {
    widths: [1024, 1200],
    open: async (page) => {
      await dayPanel(page, PERSON.paul);
      await correction(page, 0);
    },
  }),
  state("hours-day-add", "/hours", "busy", {
    open: async (page, t) => {
      await dayPanel(page, PERSON.paul);
      const form = await correction(page, 0);
      await form.getByRole("button", { name: t.addEntry }).click();
      await form.locator("select").nth(1).scrollIntoViewIfNeeded();
    },
  }),
  // Hours nobody recorded, from the shift that was planned.
  state("hours-day-missing", "/hours", "busy", {
    open: async (page, t) => {
      await dayPanel(page, PERSON.hugo);
      await foot(page).getByRole("button", { name: t.addMissingHours }).click();
      await submit(page).waitFor();
    },
  }),
  state("hours-day-void-asked", "/hours", "busy", {
    widths: [1200],
    open: async (page, t) => {
      await dayPanel(page, PERSON.paul);
      await correction(page, 0);
      await askedOf(panel(page), t.voidSession);
    },
  }),
  // Marked for it, with who voided it.
  state("hours-day-voided", "/hours", "busy", {
    open: async (page) => {
      await dayPanel(page, PERSON.paul);
      const voided = panel(page).getByRole("heading", { level: 3 }).nth(2);
      await voided.evaluate((element) => element.scrollIntoView());
    },
  }),
  state("hours-day-changed", "/hours", "busy", {
    gives: movedUnder(),
    open: async (page, t) => {
      await saved(page);
      await panel(page).getByText(t.correctionChanged).waitFor();
    },
  }),
  state("hours-day-lost", "/hours", "busy", {
    cut: "labor.correct",
    open: async (page, t) => {
      await saved(page);
      await panel(page).getByText(t.correctionUnsent).waitFor();
    },
  }),
  state("hours-day-saved", "/hours", "busy", {
    gives: { "labor.correct": () => ({ result: "accepted", events: [] }) },
    open: async (page, t) => {
      await saved(page);
      await panel(page).getByText(t.correctionSaved).waitFor();
    },
  }),

  // Export for payroll.
  state("hours-export-counting", "/hours?range=last", "admin", {
    held: "labor.export",
    open: async (page, t) => {
      await main(page).getByRole("button", { name: t.week.export }).click();
      await panel(page).getByRole("status", { name: t.loadingRows }).waitFor();
    },
  }),
  state("hours-export-failed", "/hours?range=last", "admin", {
    cut: "labor.export",
    open: async (page, t) => {
      await main(page).getByRole("button", { name: t.week.export }).click();
      await panel(page).getByText(t.week.exportFailed).waitFor();
    },
  }),
  state("hours-export-downloaded", "/hours?range=last&do=export", "admin", {
    open: async (page, t) => {
      await panel(page).getByRole("button", { name: t.week.download }).click();
      await panel(page).getByRole("status").getByText(/\.csv/).waitFor();
    },
  }),
];

// A job added: the server's answer, what came of looking up its address, and the list read
// again with it.
const jobAdded = (name: string, lookup: Lookup): Entry => {
  const added = "Elm Street garage";
  let job: Job | undefined;
  return state(name, "/jobs?do=job", "busy", {
    gives: {
      "job.create": ({ id, address = null }) => {
        const found = lookup?.outcome === "found";
        job = {
          ...FENCE,
          id,
          name: added,
          address,
          location: found ? { lat: lookup.lat, lng: lookup.lng, radiusM: 150 } : null,
          locationSource: found ? "google" : null,
        };
        return { result: "created", job, lookup };
      },
      "job.list": (_, said) =>
        job === undefined
          ? said
          : [...said, { ...job, hours: { week: 0, toDate: 0 } }].sort((a, b) =>
              a.name.localeCompare(b.name),
            ),
    },
    open: async (page, t) => {
      await page.locator("#new-job-customerId").selectOption(CUSTOMER.alder);
      await page.locator("#new-job-name").fill(added);
      await page.locator("#new-job-address").fill("14 Elm St, Providence, RI");
      await page.locator("#new-job-address").press("Enter");
      await main(page).getByText(t.jobForm.added(added)).waitFor();
    },
  });
};
// The busy company's job with no location, as the server says it.
const FENCE: Job = {
  id: JOB.fence,
  name: "Pine court fence",
  address: null,
  notes: null,
  location: null,
  locationSource: null,
  status: "open",
  customer: { id: CUSTOMER.alder, name: "Alder House" },
};
const PLACE = { lat: 41.824, lng: -71.4128 };
// A job's status is one of its facts: Change opens the choice.
const statusOpen = async (page: Page, t: Catalog, jobId: string) => {
  await panel(page).getByRole("button", { name: t.jobForm.changeStatus }).click();
  await page.locator(`#job-status-${jobId}`).waitFor();
};
const JOBS: Entry[] = [
  state("jobs-none-here", "/jobs?status=complete", "quiet"),
  state("jobs-add-new-customer", "/jobs?do=job", "admin", {
    open: async (page) => {
      await page.locator("#new-job-customerId").selectOption("new");
      await page.locator("#new-job-newCustomer").waitFor();
    },
  }),
  // Every field refused on one press: the ones left empty, and a place that is none.
  state("jobs-add-refused", "/jobs?do=job", "admin", {
    open: async (page) => {
      await page.locator("#new-job-location").fill("behind the school");
      await page.locator("#new-job-location").press("Enter");
      await page.locator('#new-job-location[aria-invalid="true"]').waitFor();
    },
  }),
  jobAdded("jobs-address-found", {
    outcome: "found",
    address: "14 Elm St, Providence, RI 02903, USA",
    exact: true,
    ...PLACE,
  }),
  jobAdded("jobs-address-approximate", {
    outcome: "found",
    address: "Elm St, Providence, RI, USA",
    exact: false,
    ...PLACE,
  }),
  jobAdded("jobs-address-not-found", { outcome: "not_found" }),
  jobAdded("jobs-address-no-answer", { outcome: "no_answer" }),
  state("jobs-panel-unsaved", `/jobs?job=${JOB.fence}`, "busy", {
    open: async (page, t) => {
      await page.locator(`#job-${JOB.fence}-notes`).fill("Ring twice");
      await page.keyboard.press("Escape");
      await unsavedAsked(page, t.unsaved.keep);
    },
  }),
  // A job with invoices keeps its customer.
  state("jobs-panel-refused", `/jobs?status=complete&job=${JOB.row}`, "busy", {
    gives: { "job.update": () => ({ result: "rejected", code: "has_invoices" }) },
    open: async (page, t) => {
      await page.locator(`#job-${JOB.row}-customerId`).selectOption(CUSTOMER.alder);
      await panel(page).getByRole("button", { name: t.saveDetails }).click();
      await panel(page).getByText(t.hasInvoices).waitFor();
    },
  }),
  state("jobs-panel-saving", `/jobs?job=${JOB.fence}`, "busy", {
    held: "job.update",
    open: async (page, t) => {
      await page.locator(`#job-${JOB.fence}-notes`).fill("Ring twice");
      await foot(page).getByRole("button", { name: t.saveDetails }).click();
      await foot(page).locator('button[aria-busy="true"]').waitFor();
    },
  }),
  state("jobs-status-open", `/jobs?job=${JOB.fence}`, "busy", {
    widths: [1024],
    open: (page, t) => statusOpen(page, t, JOB.fence),
  }),
  // An archived job of a deactivated customer stays archived.
  state("jobs-status-refused", `/jobs?status=archived&job=${JOB.dock}`, "busy", {
    gives: { "job.setStatus": () => ({ result: "rejected", code: "customer_inactive" }) },
    open: async (page, t) => {
      await statusOpen(page, t, JOB.dock);
      await page.locator(`#job-status-${JOB.dock}`).selectOption("open");
      await panel(page).getByRole("button", { name: t.setStatus }).click();
      await panel(page).getByText(t.customerInactiveOnStatus).waitFor();
    },
  }),
  state("jobs-archive-asked", `/jobs?job=${JOB.fence}`, "busy", {
    open: async (page, t) => {
      await statusOpen(page, t, JOB.fence);
      await page.locator(`#job-status-${JOB.fence}`).selectOption("archived");
      await askedOf(panel(page), t.setStatus);
    },
  }),
  state("jobs-archived", `/jobs?job=${JOB.fence}`, "busy", {
    gives: {
      "job.setStatus": ({ status }) => ({ result: "updated", job: { ...FENCE, status } }),
      "job.list": (_, said) =>
        said.map((job) => (job.id === FENCE.id ? { ...job, status: "archived" } : job)),
    },
    open: async (page, t) => {
      await statusOpen(page, t, JOB.fence);
      await page.locator(`#job-status-${JOB.fence}`).selectOption("archived");
      await confirmed(panel(page), t.setStatus);
      await panel(page).getByText(t.archivedNote).waitFor();
    },
  }),

  // A job's page, by the step it stands at.
  state("job-unscheduled", `/jobs/${JOB.porch}`, "busy"),
  state("job-working", `/jobs/${JOB.elm}`, "busy"),
  state("job-draft", `/jobs/${JOB.lofts}`, "busy"),
  state("job-waiting", `/jobs/${JOB.school}`, "busy"),
  state("job-paid", `/jobs/${JOB.mill}`, "busy"),
  // Several invoices, one of them overdue: what it owes, and the way to each.
  state("job-owes", `/jobs/${JOB.row}`, "busy", { widths: [1200] }),
  state("job-closed", `/jobs/${JOB.quarry}`, "busy"),
  state("job-gone", `/jobs/${NOBODYS}`, "busy", { status: 403 }),
  state("job-loading", `/jobs/${JOB.elm}`, "busy", {
    unread: true,
    held: "job.read",
    open: (page, t) =>
      main(page).getByRole("status", { name: t.loadingRows }).first().waitFor(),
  }),
  state("job-failure", `/jobs/${JOB.elm}`, "busy", {
    unread: true,
    cut: "job.read",
    open: (page, t) => main(page).getByText(t.loadFailed).waitFor(),
  }),

  state("customers-loading", "/customers", "admin", {
    unread: true,
    held: "customer.list",
    open: (page) => main(page).locator("[data-bar]").first().waitFor(),
  }),
  state("customers-failure", "/customers", "admin", {
    unread: true,
    cut: "customer.list",
    open: (page, t) => main(page).getByText(t.loadFailed).waitFor(),
  }),
  state("customers-add-lost", "/customers?do=customer", "busy", {
    cut: "customer.create",
    open: async (page, t) => {
      await page.locator("#new-customer-name").fill("Maple Court");
      await page.locator("#new-customer-name").press("Enter");
      await foot(page).getByText(t.requestFailed).waitFor();
    },
  }),
  state("customers-add-unsaved", "/customers?do=customer", "busy", {
    open: async (page, t) => {
      await page.locator("#new-customer-name").fill("Maple Court");
      await closePanel(page);
      await unsavedAsked(page, t.unsaved.keep);
    },
  }),
  state("customers-panel-refused", `/customers?customer=${CUSTOMER.alder}`, "busy", {
    gives: {
      "customer.deactivate": () => ({
        result: "rejected",
        code: "jobs_unarchived",
        unarchivedJobs: 3,
      }),
    },
    open: async (page, t) => {
      await confirmed(panel(page), t.deactivate);
      await panel(page).getByText(t.jobsUnarchived(3)).waitFor();
    },
  }),
  state(
    "customers-panel-jobs",
    `/customers?customer=${CUSTOMER.harbor}&at=jobs`,
    "busy",
    {
      widths: [1024],
      open: (page) => page.locator("#customer-jobs").waitFor(),
    },
  ),
  state("customers-panel-deactivated", `/customers?customer=${CUSTOMER.dock}`, "busy"),
];

// The draft's due day changed and saved, until it says what came of that.
const changedDraft = async (page: Page, t: Catalog, answer: string) => {
  await page.locator("#invoice-due").fill("2030-01-31");
  await page.getByRole("button", { name: t.invoices.save, exact: true }).click();
  await main(page).getByText(answer).waitFor();
};
// Record a payment, open on an invoice still owed.
const paymentPanel = async (page: Page, t: Catalog) => {
  await main(page).getByRole("button", { name: t.invoices.recordPayment }).click();
  await panel(page).waitFor();
};
const pay = async (page: Page, t: Catalog) => {
  await paymentPanel(page, t);
  await page.locator("#pay-amount").press("Enter");
};
const lost = async (page: Page, t: Catalog) => {
  await pay(page, t);
  await panel(page).getByText(t.invoices.unknownOutcome).waitFor();
};
// The one payment of an invoice partly paid, and its Reverse.
const reversal = async (page: Page, t: Catalog) => {
  const payments = main(page).locator('li[data-step="paid"]');
  await payments.getByRole("button", { name: t.invoices.reverse }).click();
  await payments.getByRole("group").waitFor();
  return payments;
};
const invoice = (
  name: string,
  id: string,
  rest: Partial<Omit<Entry, "name" | "path">> = {},
): Entry => state(name, `/invoices/${id}`, "busy", rest);
// A payment whose earlier try had arrived, of a smaller amount: that one stands, and the
// invoice lists it once it is read again.
const firstStands = (name: string): Entry => {
  const amountCents = 100_000;
  let first: Invoice["payments"][number] | undefined;
  return invoice(name, INVOICE.sent, {
    gives: {
      "invoice.recordPayment": ({ id, method, paidOn }) => {
        first = {
          id,
          amountCents,
          paidOn,
          method,
          note: null,
          recordedBy: "Bea Busy",
          recordedAt: new Date(),
          reversesPaymentId: null,
          reversed: false,
        };
        return { result: "rejected", code: "id_conflict" };
      },
      "invoice.read": (_, said) =>
        first === undefined
          ? said
          : {
              ...said,
              status: "partly_paid",
              paidCents: amountCents,
              owedCents: said.totalCents - amountCents,
              payments: [first],
            },
    },
    open: async (page, t) => {
      await pay(page, t);
      await main(page).getByText(t.invoices.firstTryStands).waitFor();
    },
  });
};

const INVOICES: Entry[] = [
  state("invoices-listed", "/invoices", "busy", { widths: [1024] }),
  state("invoices-none-here", "/invoices?show=paid", "crowded"),
  state("invoices-deleted", "/invoices?done=removed", "busy"),
  state("invoices-truncated", "/invoices", "busy", {
    unread: true,
    gives: { "invoice.list": (_, said) => ({ ...said, truncated: true }) },
  }),
  state("invoices-new-lost", "/invoices?do=invoice", "busy", {
    cut: "invoice.create",
    open: async (page, t) => {
      const form = page.getByRole("form", { name: t.invoices.newDraft });
      await form.locator("select").selectOption(JOB.elm);
      await submit(page).click();
      await foot(page).getByText(t.requestFailed).waitFor();
    },
  }),

  // A draft: its questions, its refusals, and an answer that never came.
  invoice("invoice-draft-no-lines", INVOICE.blank, { widths: [1024, 1200] }),
  // The job's hours beside it could not be read.
  invoice("invoice-hours-failed", INVOICE.draft, {
    unread: true,
    cut: "invoice.suggest",
    open: (page, t) => main(page).getByText(t.loadFailed).waitFor(),
  }),
  invoice("invoice-issue-asked", INVOICE.draft, {
    widths: [1024, 1200],
    open: async (page, t) => void (await askedOf(main(page), t.invoices.issue)),
  }),
  invoice("invoice-delete-asked", INVOICE.draft, {
    open: async (page, t) => void (await askedOf(main(page), t.invoices.removeDraft)),
  }),
  invoice("invoice-draft-refused", INVOICE.draft, {
    open: async (page, t) => {
      const s = t.invoices;
      await page.getByRole("button", { name: s.addLine }).click();
      // The line just added takes the focus a frame later; text typed before that lands in it.
      await main(page).locator("input:focus").waitFor();
      await main(page).getByLabel(s.price).first().fill("forty");
      await page.locator("#invoice-tax").fill("ten percent");
      await page.getByRole("button", { name: s.save, exact: true }).click();
      await page.locator('#invoice-tax[aria-invalid="true"]').waitFor();
    },
  }),
  invoice("invoice-save-refused", INVOICE.draft, {
    gives: { "invoice.update": () => ({ result: "rejected", code: "too_large" }) },
    open: (page, t) => changedDraft(page, t, t.invoices.tooLarge),
  }),
  invoice("invoice-save-lost", INVOICE.draft, {
    cut: "invoice.update",
    open: (page, t) => changedDraft(page, t, t.invoices.unknownOutcome),
  }),
  invoice("invoice-issue-refused", INVOICE.draft, {
    gives: { "invoice.issue": () => ({ result: "rejected", code: "no_number_series" }) },
    open: async (page, t) => {
      await confirmed(main(page), t.invoices.issue);
      await main(page).getByText(t.invoices.noSeries).waitFor();
    },
  }),
  invoice("invoice-issue-lost", INVOICE.draft, {
    cut: "invoice.issue",
    open: async (page, t) => {
      await confirmed(main(page), t.invoices.issue);
      await main(page).getByText(t.invoices.unknownOutcome).waitFor();
    },
  }),
  invoice("invoice-delete-lost", INVOICE.draft, {
    cut: "invoice.remove",
    open: async (page, t) => {
      await confirmed(main(page), t.invoices.removeDraft);
      await main(page).getByText(t.invoices.unknownOutcome).waitFor();
    },
  }),

  // Issued: how it stands, and the acts that ask first.
  invoice("invoice-sent", INVOICE.sent),
  invoice("invoice-overdue", INVOICE.overdue, { widths: [1024, 1200] }),
  invoice("invoice-part-paid", INVOICE.part, { widths: [1024, 1200] }),
  invoice("invoice-reversed", INVOICE.reversed),
  invoice("invoice-reverse-asked", INVOICE.part, {
    open: async (page, t) => void (await reversal(page, t)),
  }),
  invoice("invoice-reverse-refused", INVOICE.part, {
    gives: {
      "invoice.reversePayment": () => ({ result: "rejected", code: "already_reversed" }),
    },
    open: async (page, t) => {
      const payments = await reversal(page, t);
      await payments.getByRole("group").getByRole("button").first().click();
      await payments.getByText(t.invoices.notReversed.already_reversed).waitFor();
      await payments
        .getByRole("button", { name: t.invoices.reverse, disabled: false })
        .waitFor();
    },
  }),
  invoice("invoice-void-asked", INVOICE.sent, {
    open: async (page, t) => void (await askedOf(main(page), t.invoices.voidIt)),
  }),
  invoice("invoice-gone", NOBODYS, { status: 403 }),
  invoice("invoice-loading", INVOICE.sent, {
    unread: true,
    held: "invoice.read",
    open: (page, t) =>
      main(page).getByRole("status", { name: t.loadingRows }).first().waitFor(),
  }),
  invoice("invoice-failure", INVOICE.sent, {
    unread: true,
    cut: "invoice.read",
    open: (page, t) => main(page).getByText(t.loadFailed).waitFor(),
  }),
  invoice("invoice-pdf-saved", INVOICE.paid, {
    open: async (page, t) => {
      await main(page).getByRole("button", { name: t.invoices.pdf }).click();
      await main(page).getByText(/\.pdf/).waitFor();
    },
  }),
  invoice("invoice-pdf-failed", INVOICE.paid, {
    cut: "invoice.pdf",
    open: async (page, t) => {
      await main(page).getByRole("button", { name: t.invoices.pdf }).click();
      await main(page).getByText(t.requestFailed).waitFor();
    },
  }),

  // Record a payment: from a customer who has paid before, refused, and unanswered.
  invoice("invoice-payment-method", INVOICE.part, { open: paymentPanel }),
  invoice("invoice-payment-refused", INVOICE.sent, {
    gives: {
      "invoice.recordPayment": () => ({ result: "rejected", code: "overpaid" }),
    },
    open: async (page, t) => {
      await paymentPanel(page, t);
      await page.locator("#pay-amount").fill("26400");
      await page.locator("#pay-amount").press("Enter");
      await page.locator('#pay-amount[aria-invalid="true"]').waitFor();
    },
  }),
  invoice("invoice-payment-lost", INVOICE.sent, {
    cut: "invoice.recordPayment",
    open: lost,
  }),
  // The same, once the panel is closed: said under Payments.
  invoice("invoice-payment-lost-closed", INVOICE.sent, {
    cut: "invoice.recordPayment",
    open: async (page, t) => {
      await lost(page, t);
      await closePanel(page);
      // The amount is still typed there.
      await foot(page).getByRole("button", { name: t.unsaved.discard }).click();
      await panel(page).waitFor({ state: "hidden" });
      await main(page).getByText(t.invoices.unknownOutcome).waitFor();
    },
  }),
  firstStands("invoice-payment-first-stands"),
];

// Invite somebody, sent.
const invited = async (page: Page, name: string, phone: string) => {
  await page.locator("#invite-phone").fill(phone);
  await page.locator("#invite-name").fill(name);
  await page.locator("#invite-name").press("Enter");
};
// The person just invited, as the server says them.
const NOAH: Person = {
  id: NOBODYS,
  name: "Noah Keller",
  email: null,
  phone: null,
  signInPhone: "+14015550140",
  role: "worker",
  locationStamps: null,
  arrivalOffer: false,
  invited: true,
  invitedAt: new Date(),
  deactivatedAt: null,
  invitation: { status: "not_sent", sends: [] },
  addressChanges: [],
};
const person = (
  name: string,
  id: string,
  rest: Partial<Omit<Entry, "name" | "path">> = {},
): Entry => state(name, `/people?person=${id}`, "busy", rest);
// A sign-in address typed over the one a person has, and saved: the question before it.
const readdressed = async (
  page: Page,
  t: Catalog,
  id: string,
  kind: "email" | "sign_in_phone",
  typed: string,
) => {
  const { changeEmail, changeNumber } = t.personPanel;
  const act = kind === "email" ? changeEmail : changeNumber;
  await panel(page).getByRole("button", { name: act }).click();
  await page.locator(`#address-${kind}-${id}`).fill(typed);
  await panel(page).getByRole("button", { name: t.save, exact: true }).click();
  const question = panel(page).getByRole("group", { name: act });
  await question.waitFor();
  return question;
};

const PEOPLE: Entry[] = [
  state("people-invited", "/people?do=invite", "busy", {
    gives: {
      "people.invite": () => ({ result: "invited", user: NOAH }),
      "people.list": (_, said) => [...said, NOAH],
    },
    open: async (page) => {
      await invited(page, NOAH.name, "(401) 555-0140");
      // Their panel opens in the form's place, with the message to send.
      await panel(page).locator("[data-invitation]").waitFor();
    },
  }),
  state("people-invite-taken", "/people?do=invite", "busy", {
    gives: { "people.invite": () => ({ result: "rejected", code: "phone_taken" }) },
    open: async (page, t) => {
      await invited(page, "R. Medina", "(401) 555-0110");
      await panel(page).getByText(t.personPanel.phoneTakenBy("Rosa Medina")).waitFor();
    },
  }),
  state("people-invite-lost", "/people?do=invite", "busy", {
    cut: "people.invite",
    open: async (page, t) => {
      await invited(page, NOAH.name, "(401) 555-0140");
      await foot(page).getByText(t.requestFailed).waitFor();
    },
  }),

  // A person's panel: who they are to the office, and where their invitation stands.
  person("people-panel-admin", PERSON.walt),
  state("people-panel-own", "/people", "busy", {
    open: async (page) => {
      const row = main(page).getByRole("row").filter({ hasText: "Bea Busy" });
      await row.getByRole("button").first().click();
      await panel(page).waitFor();
    },
  }),
  person("people-panel-deactivated", PERSON.noel),
  person("people-panel-copied", PERSON.abel),
  person("people-panel-emailed", PERSON.ben),
  person("people-panel-not-sent", PERSON.tess),
  person("people-panel-addresses", PERSON.hugo),

  // One fact open to be changed: where their hours are stamped.
  person("people-location-open", PERSON.rosa, {
    widths: [1024],
    open: async (page, t) => {
      const { changeLocation } = t.personPanel;
      await panel(page).getByRole("button", { name: changeLocation }).click();
      await page.locator(`#location-${PERSON.rosa}`).waitFor();
    },
  }),

  // How they sign in, and what they are.
  person("people-address-asked", PERSON.rosa, {
    open: async (page, t) => {
      await readdressed(page, t, PERSON.rosa, "sign_in_phone", "(401) 555-0199");
    },
  }),
  person("people-address-removed-asked", PERSON.rosa, {
    open: async (page, t) => {
      await readdressed(page, t, PERSON.rosa, "sign_in_phone", "");
    },
  }),
  person("people-address-taken", PERSON.rosa, {
    gives: {
      "people.setSignInPhone": () => ({ result: "rejected", code: "phone_taken" }),
    },
    open: async (page, t) => {
      const typed = "(401) 555-0111";
      const asked = await readdressed(page, t, PERSON.rosa, "sign_in_phone", typed);
      await asked.getByRole("button").first().click();
      await panel(page).getByText(t.personPanel.phoneTakenBy("Dev Patel")).waitFor();
    },
  }),
  person("people-address-last", PERSON.nina, {
    gives: { "people.setEmail": () => ({ result: "rejected", code: "last_address" }) },
    open: async (page, t) => {
      const asked = await readdressed(page, t, PERSON.nina, "email", "");
      await asked.getByRole("button").first().click();
      await panel(page).getByText(t.personPanel.addressRefused.last_address).waitFor();
    },
  }),
  person("people-make-admin-asked", PERSON.rosa, {
    open: async (page, t) => void (await askedOf(panel(page), t.personPanel.makeAdmin)),
  }),
  person("people-make-worker-asked", PERSON.walt, {
    open: async (page, t) => void (await askedOf(panel(page), t.personPanel.makeWorker)),
  }),
  person("people-made-admin", PERSON.iris, {
    gives: {
      "people.setRole": () => ({
        result: "updated",
        user: { ...NOAH, id: PERSON.iris, name: "Iris Chen", role: "admin" },
        shiftsRemoved: 2,
      }),
      "people.list": (_, said) =>
        said.map((row) => (row.id === PERSON.iris ? { ...row, role: "admin" } : row)),
    },
    open: async (page, t) => {
      await confirmed(panel(page), t.personPanel.makeAdmin);
      await panel(page).getByText(t.personPanel.madeAdmin(2)).waitFor();
      await offered(panel(page), t.personPanel.makeWorker);
    },
  }),
  person("people-role-refused", PERSON.rosa, {
    gives: { "people.setRole": () => ({ result: "rejected", code: "on_the_clock" }) },
    open: async (page, t) => {
      await confirmed(panel(page), t.personPanel.makeAdmin);
      await panel(page).getByText(t.personPanel.onTheClock).waitFor();
      await offered(panel(page), t.personPanel.makeAdmin);
    },
  }),
];

const SETTINGS: Entry[] = [
  state("settings-switch-asked", "/settings", "busy", {
    open: async (page, t) => {
      await askedOf(main(page), t.settings.enforcementTurnOff);
    },
  }),
  state("settings-refused", "/settings", "admin", {
    open: async (page, t) => {
      await page.locator("#company-phone").fill("401");
      await page.locator("#company-terms").fill("400");
      await page.getByRole("button", { name: t.settings.saveCompany }).click();
      await main(page).getByText(t.settings.badTerms).waitFor();
    },
  }),
];

export const STATES: readonly Entry[] = [
  ...SHELL,
  ...TODAY,
  ...SCHEDULE,
  ...HOURS,
  ...JOBS,
  ...INVOICES,
  ...PEOPLE,
  ...SETTINGS,
];
