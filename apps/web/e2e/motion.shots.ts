// What moves in the office, at normal speed on the running page (motion.config.ts). Each
// movement below is made once with motion and once with it reduced, and leaves in LOOK_DIR:
//
// - in Chromium, a film of it, `<movement>-chromium[-reduced].webm`, 60 pictures a second;
// - `<movement>-<browser>[-reduced].json`, how the watched element stood at every frame that
//   changed it: its opacity, place, ground, ink and words, in ms from the first press;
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
import { noBadge, signedIn } from "./reach";
import { CATALOGS, SCREENS, type As } from "./screens";

const dir = process.env.LOOK_DIR ?? "";
const names = (process.env.LOOK_SCREENS ?? "").split(/\s+/).filter(Boolean);

type Step = (page: Page, t: Catalog) => Promise<void>;
type Movement = {
  as: As;
  path: string;
  // The element watched, by a selector: it may not be on the page yet. `::before` at its
  // end reads that box of it.
  watch: string;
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
const pressed = (path: string, watch: string, ready?: Step): Movement => ({
  as: "admin",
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

const PANEL = "dialog[open]";
// The words of a panel, under its head.
const TEXT = `${PANEL} > div:nth-child(2)`;
const LEAVING = "[data-leaving]";
const rowButton = "main table tbody button";
const secondRow: Step = (page) =>
  page.locator("main tbody tr[data-row]").nth(1).locator("button").last().click();
const opened: Step = async (page) => {
  await page.locator(rowButton).first().click();
  await page.locator(PANEL).waitFor();
};
// Every answer kept back a moment, as a slow line keeps it.
const slow: Step = async (page) => {
  await page.route("**/api/trpc/**", async (route) => {
    await new Promise((later) => setTimeout(later, 700));
    await route.continue();
  });
};
const undo = SCREENS.find((s) => s.name === "schedule-toast-undo")!;

const MOVES: Record<string, Movement> = {
  "press-main": pressed("/jobs", button("primary")),
  // Schedule's Next: a plain quiet button, where a filter already chosen does not ease.
  "press-second": pressed("/schedule", `${button("secondary")}:not([aria-pressed])`),
  "press-row": pressed("/people", "main tbody tr[data-row] td:nth-child(4)"),
  "press-tab": pressed("/jobs", 'main nav a[href="/customers"]'),
  "press-card": pressed("/schedule", "main [data-shift]"),
  "hover-second": hovered("/schedule", `${button("secondary")}:not([aria-pressed])`),
  "hover-row": hovered("/people", "main tbody tr[data-row] td:nth-child(4)"),
  "press-remove": pressed("/people", button("destructive", PANEL), opened),
  "press-text": pressed("/jobs", button("textAction", "header details"), (page) =>
    page.locator("header details summary").click(),
  ),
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
    watch: TEXT,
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
    watch: TEXT,
    ready: opened,
    act: secondRow,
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
  search: {
    as: "admin",
    path: "/jobs",
    watch: PANEL,
    act: (page) => page.keyboard.press("Control+k"),
  },
  // The message with Undo: it comes, waits while it has the focus, and goes by itself.
  undo: {
    as: "admin",
    path: undo.path,
    watch: "[data-toast]",
    act: async (page, t) => {
      await undo.open?.(page, t);
      await page.waitForTimeout(500);
      await page.evaluate(() => (document.activeElement as HTMLElement).blur());
    },
    after: 9_500,
  },
  "undo-leave": {
    as: "admin",
    path: undo.path,
    watch: LEAVING,
    ready: undo.open,
    act: (page) => page.evaluate(() => (document.activeElement as HTMLElement).blur()),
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
  "hours-week": {
    as: "admin",
    path: "/hours",
    watch: "main table",
    ready: slow,
    act: (page, t) => page.getByRole("button", { name: t.week.lastWeek }).click(),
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
