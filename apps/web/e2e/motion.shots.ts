// What moves in the office, at normal speed on the running page (motion.config.ts). Each
// movement below is made once with motion and once with it reduced, and leaves in LOOK_DIR:
//
// - in Chromium, a film of it, `<movement>-chromium[-reduced].webm`, 60 pictures a second;
// - `<movement>-<browser>[-reduced].json`, how the watched element stood at every frame that
//   changed it: its opacity, place, ground, ink, ring and words, in ms from the first press;
// - for what is seen leaving, `watch` names its picture, `[data-leaving]`;
// - a line in times.txt: after each press, key, release and hover, the first frame that changed it
//   and the last.
//
// A frame reads the page as it is about to be drawn, so a change in the first frame says
// under 17 ms. LOOK_SCREENS narrows the run to some movements.
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { expect, test, type Page } from "@playwright/test";

import type { Catalog } from "../src/app/i18n/en";
import { go } from "./go";
import { SHIFT } from "./look-ids";
import { network, type Gives } from "./network";
import { PANEL, PANEL_BODY, submit } from "./panel";
import { noBadge, signedIn } from "./reach";
import { CATALOGS, SCREENS, type As } from "./screens";
import { corrected, IRIS_LATER, IRIS_REMOVED, laterEnd, removed } from "./states";

const dir = process.env.LOOK_DIR ?? "";
const names = (process.env.LOOK_SCREENS ?? "").split(/\s+/).filter(Boolean);

type Step = (page: Page, t: Catalog) => Promise<void>;
type Movement = {
  as: As;
  path: string;
  // The element watched, by a selector: it may not be on the page yet. `::before` at its
  // end reads that box of it.
  watch: string;
  // What the server would say, said in its place from there on (network.ts).
  gives?: Gives;
  ready?: Step;
  // The movement; none where the page's own arrival is it.
  act?: Step;
  // How long it is watched once `act` is done, in ms.
  after?: number;
  width?: number;
};

const button = (kind: string, within = "main") =>
  `${within} button[class*="controls_${kind}__"]:not(:disabled)`;

// A button held down a moment and let go. The pointer is on it well before, so its hover is
// over; what its click would do is stopped, so only the press is seen.
const pressed = (
  path: string,
  watch: string,
  ready?: Step,
  as: As = "admin",
): Movement => ({
  as,
  path,
  watch,
  ready: async (page, t) => {
    await ready?.(page, t);
    await page.locator(watch).first().hover();
    await page.evaluate(() =>
      addEventListener(
        "click",
        (e) => (e.stopImmediatePropagation(), e.preventDefault()),
        {
          capture: true,
          once: true,
        },
      ),
    );
  },
  act: async (page) => {
    await page.mouse.down();
    await page.waitForTimeout(300);
    await page.mouse.up();
  },
});

// The pointer over a thing, a moment, and away from it.
const hovered = (path: string, watch: string): Movement => ({
  as: "admin",
  path,
  watch,
  act: async (page) => {
    await page.locator(watch).first().hover();
    await page.waitForTimeout(300);
    await page.mouse.move(0, 0);
  },
});

const LEAVING = "[data-leaving]";
const rowButton = "main table tbody button";
const secondRow: Step = (page) =>
  page.locator("main tbody tr[data-row]").nth(1).locator("button").last().click();
const opened: Step = async (page) => {
  await page.locator(rowButton).first().click();
  await page.locator(PANEL).waitFor();
};
// The last of a row's days, which a panel beside the week would cover.
const lastDay: Step = (page) =>
  page.locator("main tbody tr[data-row]").first().locator("button").last().click();
const FIGURES = "main tbody td:not(:first-child) > *";
// Every answer kept back a moment, as a slow line keeps it.
const slow: Step = async (page) => {
  await page.route("**/api/trpc/**", async (route) => {
    await new Promise((later) => setTimeout(later, 700));
    // On to what the movement says in the server's place, or to the server.
    await route.fallback();
  });
};
const refused = SCREENS.find((s) => s.name === "schedule-toast-undo-refused")!;

// The form a page's main button opens, by the name it opens under.
const adds = (what: string): Step => {
  return async (page) => {
    await page.locator(`main button[data-opens="${what}"]`).first().click();
    await page.locator(PANEL).waitFor();
  };
};
// Records opened by their rows, so many ms apart: from within the page, since a press made
// from outside it takes longer than that on its way.
const rowsPressed = (page: Page, rows: number, every: number) =>
  page.evaluate(
    async ([rows, every]) => {
      const openers = document.querySelectorAll<HTMLElement>(
        "main tbody tr[data-row] [data-open]",
      );
      for (let n = 0; n < rows; n++) {
        if (n > 0) await new Promise((later) => setTimeout(later, every));
        openers[n]!.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
        openers[n]!.click();
      }
    },
    [rows, every] as const,
  );
// A customer's notes, typed over and ready to be saved on a slow line.
const typed: Step = async (page, t) => {
  await opened(page, t);
  await page.locator(`${PANEL} textarea`).fill(`Side door, ${Date.now()}`);
  await slow(page, t);
};

const MOVES: Record<string, Movement> = {
  "press-main": pressed("/jobs", button("primary")),
  // Schedule's Next: a plain quiet button, where a filter already chosen does not ease.
  "press-second": pressed("/schedule", `${button("secondary")}:not([aria-pressed])`),
  "press-row": pressed("/people", "main tbody tr[data-row] td:nth-child(4)"),
  "press-filter": pressed("/jobs", 'main button[aria-pressed="false"]'),
  "press-link": pressed("/", 'main a[href^="mailto:"]', undefined, null),
  "press-tab": pressed("/jobs", 'main nav a[href="/customers"]'),
  "press-card": pressed("/schedule", "main [data-shift]"),
  "hover-second": hovered("/schedule", `${button("secondary")}:not([aria-pressed])`),
  "hover-row": hovered("/people", "main tbody tr[data-row] td:nth-child(4)"),
  "press-remove": pressed("/people", button("quiet", PANEL), opened),
  "press-text": pressed("/jobs", "header details button", (page) =>
    page.locator("header details summary").click(),
  ),
  // The ring round what the keyboard comes to.
  "focus-ring": {
    as: "admin",
    path: "/jobs",
    watch: 'main button[data-opens="job"]',
    ready: async (page) => {
      await page.locator('main button[data-opens="job"]').focus();
      await page.keyboard.press("Shift+Tab");
    },
    act: (page) => page.keyboard.press("Tab"),
  },
  "panel-open": {
    as: "admin",
    path: "/jobs",
    watch: PANEL,
    act: (page) => page.locator(rowButton).first().click(),
  },
  "panel-close": {
    as: "admin",
    path: "/jobs",
    watch: PANEL,
    ready: opened,
    act: (page) => page.keyboard.press("Escape"),
  },
  "record-open": {
    as: "admin",
    path: "/people",
    watch: PANEL_BODY,
    act: (page) => page.locator(rowButton).first().click(),
  },
  "record-leave": {
    as: "admin",
    path: "/people",
    watch: LEAVING,
    ready: opened,
    act: (page) => page.keyboard.press("Escape"),
  },
  "record-change": {
    as: "admin",
    path: "/people",
    watch: PANEL_BODY,
    ready: opened,
    act: secondRow,
  },
  // Five of them pressed one after another end on the fifth.
  "record-quick": {
    as: "admin",
    path: "/people",
    watch: PANEL,
    ready: opened,
    act: (page) => rowsPressed(page, 5, 60),
  },
  // Closed, and opened again before it has gone.
  "record-again": {
    as: "admin",
    path: "/people",
    watch: PANEL_BODY,
    ready: opened,
    act: async (page) => {
      await page.evaluate(async () => {
        const escape = { key: "Escape", bubbles: true, cancelable: true };
        document.dispatchEvent(new KeyboardEvent("keydown", escape));
        await new Promise((later) => setTimeout(later, 33));
      });
      await rowsPressed(page, 1, 0);
    },
  },
  // A day of somebody's hours, in the same panel.
  "day-open": {
    as: "admin",
    path: "/hours?range=last",
    watch: PANEL_BODY,
    act: (page) => page.locator(rowButton).first().click(),
  },
  // Another day in the column beside the week, and the column's own list again after it.
  "day-change": {
    as: "admin",
    path: "/hours?range=last",
    watch: PANEL_BODY,
    ready: opened,
    act: secondRow,
  },
  "day-leave": {
    as: "admin",
    path: "/hours?range=last",
    watch: LEAVING,
    ready: opened,
    act: (page) => page.keyboard.press("Escape"),
  },
  // Under 1,200 px the days change place beside the panel, by whole columns, and back.
  "hours-beside": {
    as: "admin",
    path: "/hours?range=last",
    width: 1024,
    watch: FIGURES,
    act: lastDay,
  },
  "hours-beside-back": {
    as: "admin",
    path: "/hours?range=last",
    width: 1024,
    watch: FIGURES,
    ready: async (page, t) => {
      await lastDay(page, t);
      await page.locator(PANEL).waitFor();
    },
    act: (page) => page.keyboard.press("Escape"),
  },
  "schedule-beside": {
    as: "busy",
    path: "/schedule",
    width: 1024,
    watch: FIGURES,
    act: (page) => page.locator("main [data-shift]").last().click(),
  },
  // Below 768 px a record is a page of its own; Back returns to its row.
  "record-page": {
    as: "admin",
    path: "/people",
    width: 390,
    watch: PANEL_BODY,
    act: (page) => page.locator(rowButton).first().click(),
  },
  "record-page-back": {
    as: "admin",
    path: "/people",
    width: 390,
    watch: PANEL,
    ready: opened,
    act: (page) => page.locator(`${PANEL} [data-close]`).click(),
  },
  // A form, over the page at every width: its words, the shade behind it, and both gone.
  "form-open": {
    as: "admin",
    path: "/jobs",
    watch: PANEL_BODY,
    act: adds("job"),
  },
  "form-leave": {
    as: "admin",
    path: "/jobs",
    watch: LEAVING,
    ready: adds("job"),
    act: (page) => page.keyboard.press("Escape"),
  },
  "form-shade": {
    as: "admin",
    path: "/jobs",
    watch: `${PANEL}::backdrop`,
    act: async (page, t) => {
      await adds("job")(page, t);
      await page.waitForTimeout(400);
      await page.keyboard.press("Escape");
    },
  },
  // Under 1,024 px the panel lies over the page, which darkens behind it.
  shade: {
    as: "admin",
    path: "/people",
    width: 900,
    watch: `${PANEL}::backdrop`,
    act: async (page) => {
      await page.locator(rowButton).first().click();
      await page.waitForTimeout(400);
      await page.keyboard.press("Escape");
    },
  },
  // Closed while it is still coming in.
  "panel-turned": {
    as: "admin",
    path: "/jobs",
    watch: PANEL,
    act: async (page) => {
      await page.locator(rowButton).first().click();
      await page.waitForTimeout(60);
      await page.keyboard.press("Escape");
    },
  },
  "person-menu": {
    as: "admin",
    path: "/jobs",
    watch: "header details > :not(summary)",
    act: (page) => page.locator("header details summary").click(),
  },
  "office-menu": {
    as: "admin",
    path: "/jobs",
    width: 390,
    watch: "#office-nav",
    act: (page) => page.locator('nav button[aria-controls="office-nav"]').click(),
  },
  // The parts of Privacy, a line that opens in place.
  "fold-open": {
    as: null,
    path: "/privacy",
    width: 390,
    watch: "main details",
    act: (page) => page.locator("main details summary").click(),
  },
  "other-dates": {
    as: "admin",
    path: "/hours",
    width: 900,
    watch: "#hours-dates",
    act: (page, t) => page.getByRole("button", { name: t.week.otherDates }).click(),
  },
  search: {
    as: "admin",
    path: "/jobs",
    watch: "dialog[data-command]",
    act: (page) => page.keyboard.press("Control+k"),
  },
  // The message with Undo: it comes, waits while it has the focus, and goes by itself.
  undo: {
    as: "busy",
    path: "/schedule",
    watch: "[data-toast]",
    gives: IRIS_REMOVED,
    act: async (page, t) => {
      await removed(page, t);
      await page.waitForTimeout(500);
      await page.evaluate(() => (document.activeElement as HTMLElement).blur());
    },
    after: 9_500,
  },
  "undo-leave": {
    as: "busy",
    path: "/schedule",
    watch: LEAVING,
    gives: IRIS_REMOVED,
    ready: async (page, t) => void (await removed(page, t)),
    act: (page) => page.evaluate(() => (document.activeElement as HTMLElement).blur()),
    after: 9_500,
  },
  // A panel opened meanwhile takes it along.
  "undo-in-panel": {
    as: "busy",
    path: "/schedule",
    watch: "[data-toast]",
    gives: IRIS_REMOVED,
    ready: async (page, t) => void (await removed(page, t)),
    act: (page) => page.locator(`main [data-shift="${SHIFT.rosa}"]`).click(),
  },
  // Undo refused: the message says why in its place, and stays.
  "undo-refused": {
    as: "busy",
    path: refused.path,
    watch: "[data-toast]",
    gives: refused.gives!,
    act: refused.open!,
    after: 9_500,
  },
  // Its bars, and its rows in their place.
  bars: {
    as: "admin",
    path: "/people",
    watch: "main [data-bar]",
    ready: async (page, t) => {
      await go(page, "/jobs");
      await slow(page, t);
    },
    act: (page) => page.locator('header nav a[href="/people"]').click(),
    after: 1_500,
  },
  rows: {
    as: "admin",
    path: "/people",
    watch: "main tbody tr[data-row]",
    ready: async (page, t) => {
      await go(page, "/jobs");
      await slow(page, t);
    },
    act: (page) => page.locator('header nav a[href="/people"]').click(),
    after: 1_500,
  },
  // The same rows read again, as they are every so often: nothing of it is seen.
  refresh: {
    as: "admin",
    path: "/people",
    watch: "main tbody",
    act: async (page) => {
      const answer = page.waitForResponse("**/api/trpc/**people.list**");
      await page.evaluate(() => {
        const now = Date.now;
        Date.now = () => now() + 60_000;
        window.dispatchEvent(new Event("visibilitychange"));
      });
      await answer;
    },
  },
  // A row just added, alone.
  "row-added": {
    as: "admin",
    path: "/customers",
    watch: "main tbody tr[data-fresh]",
    ready: async (page, t) => {
      await adds("customer")(page, t);
      await page.locator("#new-customer-name").fill(`Maple Court ${Date.now()}`);
    },
    act: (page) => page.keyboard.press("Enter"),
    after: 1_500,
  },
  // Save while it waits, and what is said when it is done.
  save: {
    as: "admin",
    path: "/customers",
    watch: `${PANEL} button[type="submit"]`,
    ready: typed,
    act: (page) => submit(page).click(),
    after: 2_500,
  },
  "save-said": {
    as: "admin",
    path: "/customers",
    watch: `${PANEL} [class*="side-panel_note__"]`,
    ready: typed,
    act: (page) => submit(page).click(),
    after: 2_500,
  },
  // A correction saved: the day takes its form's place.
  "day-saved": {
    as: "busy",
    path: "/hours",
    watch: PANEL_BODY,
    gives: { "labor.correct": () => ({ result: "accepted", events: [] }) },
    ready: corrected,
    act: (page) => submit(page).click(),
    after: 1_500,
  },
  // A shift's new hours: on its card with the press, "Saving…" after a moment, then what was
  // done.
  "shift-changed": {
    as: "busy",
    path: "/schedule",
    watch: `main [data-shift="${SHIFT.iris}"]`,
    gives: IRIS_LATER,
    ready: slow,
    act: laterEnd,
    after: 2_500,
  },
  "shift-said": {
    as: "busy",
    path: "/schedule",
    watch: "[data-toast]",
    gives: IRIS_LATER,
    ready: slow,
    act: laterEnd,
    after: 2_500,
  },
  // An answer quicker than the bars.
  "hours-quick": {
    as: "admin",
    path: "/hours",
    watch: FIGURES,
    act: (page, t) => page.getByRole("button", { name: t.schedule.previousWeek }).click(),
    after: 1_000,
  },
  "hours-week": {
    as: "admin",
    path: "/hours",
    watch: "main table",
    ready: slow,
    act: (page, t) => page.getByRole("button", { name: t.schedule.previousWeek }).click(),
    after: 1_500,
  },
  // Two weeks back, 60 ms apart: the wait starts again with the second.
  "hours-weeks": {
    as: "admin",
    path: "/hours",
    watch: "main table",
    ready: slow,
    act: async (page, t) => {
      const before = page.getByRole("button", { name: t.schedule.previousWeek });
      await before.click();
      await page.waitForTimeout(60);
      await before.click();
    },
    after: 1_500,
  },
  "schedule-week": {
    as: "admin",
    path: "/schedule",
    watch: "main table",
    ready: slow,
    // The week before is read ahead; the one before that is not.
    act: async (page, t) => {
      const before = page.getByRole("button", { name: t.schedule.previousWeek });
      await before.click();
      await page.waitForTimeout(300);
      await before.click();
    },
    after: 1_500,
  },
  "to-jobs": {
    as: "admin",
    path: "/today",
    watch: "main h1",
    act: (page) => page.locator('header nav a[href="/jobs"]').click(),
    after: 1_500,
  },
  // The four colours on the homepage, the last of them.
  home: { as: null, path: "/", watch: "main ul li:nth-child(4)::before", after: 1_000 },
};

// Runs in the page, from its first script on where the page's arrival is the movement.
type Seen = {
  marks: { kind: string; at: number }[];
  looks: { at: number; is: string }[];
  frames: number;
  longest: number;
};
function watching(selector: string): void {
  const seen: Seen = { marks: [], looks: [], frames: 0, longest: 0 };
  (window as unknown as { seen: Seen }).seen = seen;
  for (const kind of ["pointerdown", "pointerup", "keydown"])
    addEventListener(kind, (e) => seen.marks.push({ kind, at: e.timeStamp }), {
      capture: true,
    });
  const [, css = "", box] = /^(.*?)(::\w+)?$/.exec(selector) ?? [];
  // The pointer comes over what is watched, and leaves it.
  for (const [type, kind] of [
    ["pointerover", "over"],
    ["pointerout", "away"],
  ] as const)
    addEventListener(
      type,
      (e) => {
        const on = e.target instanceof Element ? e.target.closest(css) : null;
        if (on !== null && !on.contains(e.relatedTarget as Node | null))
          seen.marks.push({ kind, at: e.timeStamp });
      },
      { capture: true },
    );
  const read = (): string => {
    const el = document.querySelector<HTMLElement>(css);
    if (el === null) return "not there";
    const s = getComputedStyle(el, box);
    let opacity = box === undefined ? 1 : Number(s.opacity);
    for (let up: Element | null = el; up !== null; up = up.parentElement)
      opacity *= Number(getComputedStyle(up).opacity);
    const at = el.getBoundingClientRect();
    return [
      `opacity ${opacity.toFixed(2)}`,
      `at ${at.x.toFixed(1)} ${at.y.toFixed(1)}, ${at.width.toFixed(1)} by ${at.height.toFixed(1)}`,
      `ground ${s.backgroundColor}`,
      `ink ${s.color}`,
      `ring ${s.outlineStyle === "none" ? "none" : s.outlineWidth}`,
      `clip ${s.clipPath}`,
      (el.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 200),
    ].join(" | ");
  };
  let last = 0;
  // The clock as it reads, not the frame's own time, which is before the press it shows.
  const look = () => {
    const is = read();
    const now = performance.now();
    if (seen.looks.at(-1)?.is !== is) seen.looks.push({ at: now, is });
    if (last > 0) seen.longest = Math.max(seen.longest, now - last);
    last = now;
    seen.frames += 1;
    requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
}

// After each mark, the first frame that changed what is watched and the last.
function told({ marks, looks, frames, longest }: Seen): string {
  const from = marks.length > 0 ? marks : [{ kind: "opened", at: 0 }];
  const parts = from.flatMap(({ kind, at }, i) => {
    const next = from[i + 1]?.at ?? Infinity;
    const changed = looks.map((l) => l.at).filter((t) => t > at && t <= next);
    if (changed.length === 0) return [];
    const [first, end] = [changed[0]!, changed.at(-1)!].map((t) => Math.round(t - at));
    return [`${kind} ${first} to ${end} ms`];
  });
  return `${parts.join(", ") || "nothing moved"}; ${frames} frames, the longest ${Math.round(longest)} ms`;
}

for (const [name, move] of Object.entries(MOVES)) {
  for (const reduced of [false, true]) {
    if (names.length > 0 && !names.includes(name)) continue;
    test(`${name}${reduced ? ", reduced" : ""}`, async ({ browser }, info) => {
      expect(dir, "LOOK_DIR is set").not.toBe("");
      mkdirSync(dir, { recursive: true });
      const { baseURL = "", viewport } = info.project.use;
      const size = { width: move.width ?? 1280, height: viewport?.height ?? 800 };
      const t = CATALOGS.en;
      const page = await signedIn(browser, baseURL, move.as, "en", {
        viewport: size,
        reducedMotion: reduced ? "reduce" : "no-preference",
      });
      const file = `${name}-${info.project.name}${reduced ? "-reduced" : ""}`;
      const films = info.project.name === "chromium";
      if (move.act !== undefined) {
        // Opened twice: the first time the development server compiles the page.
        await go(page, move.path);
        await go(page, move.path);
        await page.waitForLoadState("networkidle").catch(() => undefined);
        await page.evaluate(() => document.fonts.ready.then(() => undefined));
        if (move.gives !== undefined) await network(page, { gives: move.gives });
        await move.ready?.(page, t);
        await noBadge(page);
        await page.waitForTimeout(500);
        await page.evaluate(watching, move.watch);
      } else {
        await go(page, move.path);
        await page.addInitScript(watching, move.watch);
      }
      if (films) {
        const path = join(dir, `${file}.webm`);
        await page.screencast.start({ path, size, fps: 60 });
      }
      await page.waitForTimeout(200);
      if (move.act !== undefined) await move.act(page, t);
      else await go(page, move.path);
      await page.waitForTimeout(move.after ?? 600);
      if (films) await page.screencast.stop();
      const seen = await page.evaluate(() => (window as unknown as { seen: Seen }).seen);
      const zero = seen.marks[0]?.at ?? 0;
      writeFileSync(
        join(dir, `${file}.json`),
        JSON.stringify(
          seen.looks.map((l) => ({ ms: Math.round((l.at - zero) * 10) / 10, is: l.is })),
          null,
          1,
        ),
      );
      const line = `${file}: ${told(seen)}`;
      appendFileSync(join(dir, "times.txt"), `${line}\n`);
      console.log(line);
      await page.context().close();
    });
  }
}
