// What a sheet does with a press (src/sheet-rules.ts), that every sheet can be left, and what
// a form does with the office's answer.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

import { offeredMethod, planOf } from "@trader/api/contract";
import { describe, expect, it, vi } from "vitest";

// React Native's own module does not load in a test; the forms' rules need none of it.
vi.mock("react-native", () => ({ useWindowDimensions: () => ({}) }));

import { amountText } from "../src/admin/invoices";
import {
  carriedOn,
  endEarlyOffered,
  offeredShift,
  type Week,
  type WeekShift,
  weekDays,
} from "../src/admin/schedule";
import { changed, settled, wayOut } from "../src/sheet-rules";
import { offeredEnd } from "../src/sync/crew";
import { time } from "../src/theme";

describe("a sheet's act", () => {
  it("takes no press in the first half second, and every one after", () => {
    const opened = 1_000_000;
    expect(time.settle).toBe(500);
    // The second of two quick taps, and one just short of the time.
    expect(settled(opened, opened)).toBe(false);
    expect(settled(opened, opened + 180)).toBe(false);
    expect(settled(opened, opened + 499)).toBe(false);
    expect(settled(opened, opened + 500)).toBe(true);
    expect(settled(opened, opened + 60_000)).toBe(true);
  });

  it("takes none before the sheet is there, and is not held by a clock set back", () => {
    expect(settled(null, 1_000_000)).toBe(false);
    expect(settled(1_000_000, 900_000)).toBe(true);
  });
});

describe("leaving a sheet", () => {
  const form = { busy: false, changed: true, asked: null, now: 10_000 };

  it("closes at once where nothing was changed, and asks where something was", () => {
    expect(wayOut({ ...form, changed: false })).toBe("close");
    expect(wayOut(form)).toBe("ask");
  });

  it("does nothing while a save is on its way", () => {
    expect(wayOut({ ...form, busy: true })).toBe("stay");
    expect(wayOut({ ...form, busy: true, changed: false })).toBe("stay");
    expect(wayOut({ ...form, busy: true, asked: 1_000 })).toBe("stay");
  });

  it("never discards by itself: another way out goes back to the form", () => {
    expect(wayOut({ ...form, asked: 9_000 })).toBe("back");
    // The second of two quick taps leaves the question where it is.
    expect(wayOut({ ...form, asked: 9_900 })).toBe("stay");
    // Put back while the question stands: nothing to lose any more.
    expect(wayOut({ ...form, changed: false, asked: 9_000 })).toBe("close");
  });
});

describe("a form's change", () => {
  const ANA = "ana";
  const NOW = { day: "2026-12-14", minute: "05:00" };
  const shift: WeekShift = {
    id: "shift",
    workDate: "2026-12-11",
    expectedStart: "06:30",
    expectedEnd: "14:00",
    worker: { id: ANA, name: "Ana Ruiz", active: true },
    job: { id: "oak", name: "Oak Ave", status: "open", located: true },
    mayClockIn: true,
    blockedBy: null,
    locked: false,
    copyId: null,
  };
  const week: Week = {
    weekStart: "2026-12-07",
    timezone: "America/New_York",
    days: weekDays("2026-12-07"),
    shifts: [shift],
  };

  it("in a new shift is what was chosen, never what a last shift filled in", () => {
    const { filled, ...last } = offeredShift([week], ANA, ["oak"], "2026-12-15", NOW);
    expect(filled).toBe(true);
    const given = { personId: ANA as string | null, ...last };
    expect(changed(given, { ...given })).toBe(false);
    expect(changed(given, { ...given, jobId: "elm" })).toBe(true);
    expect(changed(given, { ...given, start: "06:45" })).toBe(true);
    // A person chosen in a form that asked who is a choice.
    expect(changed({ ...given, personId: null }, given)).toBe(true);
  });

  it("in a planned shift is against the shift the sheet stands on", () => {
    const was = planOf(shift);
    expect(changed(was, planOf(shift))).toBe(false);
    for (const one of [
      { userId: "luis" },
      { jobId: "elm" },
      { workDate: "2026-12-12" },
      { expectedStart: "07:00" },
      { expectedEnd: "15:00" },
    ]) {
      expect(changed(was, { ...was, ...one })).toBe(true);
      // Changed and put back.
      expect(changed(was, { ...was, ...one, ...was })).toBe(false);
    }
    // Somebody else changed the hours meanwhile: what was chosen here is still a change.
    const mine = { ...was, jobId: "elm" };
    const on = carriedOn(shift, mine, { ...shift, expectedEnd: "15:00" });
    expect(changed(planOf(on.shift), on.form)).toBe(true);
    expect(changed(planOf(on.shift), planOf(on.shift))).toBe(false);
  });

  it("in ending a shift early is another time than the one offered", () => {
    const endAt = endEarlyOffered(shift, NOW);
    expect(changed({ endAt }, { endAt })).toBe(false);
    expect(changed({ endAt }, { endAt: "12:00" })).toBe(true);
  });

  it("in moving someone is a job chosen, or another end than the one it started at", () => {
    const given = { jobId: null as string | null, end: offeredEnd("10:00") };
    expect(changed(given, { ...given })).toBe(false);
    expect(changed(given, { ...given, jobId: "elm" })).toBe(true);
    expect(changed(given, { ...given, end: "16:00" })).toBe(true);
  });

  it("in a payment is any field but as it opened, at what is owed", () => {
    const { method } = offeredMethod("cash");
    const given = {
      paid: amountText(55_640),
      paidOn: "2026-12-14",
      method: method as string,
      memo: "",
    };
    expect(given).toMatchObject({ paid: "556.40", method: "cash" });
    expect(changed(given, { ...given })).toBe(false);
    for (const one of [
      { paid: "100" },
      { paidOn: "2026-12-13" },
      { method: "check" },
      { memo: "Check 1204" },
    ]) {
      expect(changed(given, { ...given, ...one })).toBe(true);
    }
  });

  it("in an email is another address than the customer's own", () => {
    const given = { to: "manager@harborview.invalid" };
    expect(changed(given, { to: "manager@harborview.invalid" })).toBe(false);
    expect(changed(given, { to: "manager@harborview.invalidx" })).toBe(true);
    expect(changed({ to: "" }, { to: "" })).toBe(false);
  });
});

const src = fileURLToPath(new URL("../src", import.meta.url).href);
const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : [path];
  });
const sources = files(src)
  .filter((path) => path.endsWith(".tsx"))
  .map((path) => [relative(src, path), readFileSync(path, "utf8")] as const);

// Every opening tag of an element, whole: up to the ">" outside its braces.
function tags(source: string, name: string): string[] {
  const found: string[] = [];
  for (const m of source.matchAll(new RegExp(`<${name}(?=[\\s>])`, "g"))) {
    let deep = 0;
    let end = m.index;
    for (; end < source.length; end++) {
      const c = source[end];
      if (c === "{") deep += 1;
      if (c === "}") deep -= 1;
      if (c === ">" && deep === 0) break;
    }
    found.push(source.slice(m.index, end + 1));
  }
  return found;
}

const pages = sources.flatMap(([file, source]) =>
  tags(source, "SheetPage").map((tag) => [file, tag] as const),
);

describe("every sheet", () => {
  it("has a way out: an X, or the two answers of a question", () => {
    expect(pages.length).toBeGreaterThan(8);
    for (const [file, tag] of pages) {
      const id = /testID="([^"]+)"/.exec(tag)?.[1];
      const cross = /\bcloseID="[^"]+"/.test(tag);
      // Both answers stand where the finger was, and wait out the half second.
      const answers =
        (tag.match(/<SheetAct\b/g) ?? []).length === 2 && !/<Button\b/.test(tag);
      expect([file, id, cross || answers]).toEqual([file, id, true]);
      // A form is left by its X also where its Cancel has no room.
      if (/\bform=/.test(tag)) expect([file, id, cross]).toEqual([file, id, true]);
    }
  });

  it("lends its answers to the pages that ask, which come up under the finger too", () => {
    const page = sources.find(([file]) => file === "ui/disclosure.tsx")![1];
    expect(tags(page, "SheetAct")).toHaveLength(3);
    expect(tags(page, "Button")).toEqual([]);
    const asking = sources.filter(([, source]) => tags(source, "AskPage").length > 0);
    expect(asking.map(([file]) => file)).toContain("app/biometric-offer.tsx");
  });

  // The failure: Cancel came in wearing the pressed tint of the Keep editing it took the
  // place of, still fading on Android.
  it("draws each button at its foot anew, never one in another's place", () => {
    const sheet = sources.find(([file]) => file === "ui/sheet.tsx")![1];
    expect(sheet).toMatch(/<Button key=\{props\.testID\} /);
  });

  it("is the app's one modal, and shows a page with that way out", () => {
    const modal = sources.filter(([, source]) => /<Modal\b/.test(source));
    expect(modal.map(([file]) => file)).toEqual(["ui/sheet.tsx"]);
    for (const [file, source] of sources) {
      const sheets = tags(source, "Sheet").length;
      const shown = tags(source, "SheetPage").length;
      expect([file, shown >= sheets]).toEqual([file, true]);
    }
  });
});

// An admin's: a move, a shift, a payment, an email.
describe("a form the office answers", () => {
  const forms = sources.filter(([, source]) => source.includes("= useSignInAct("));

  // The failure: the next form opened already "Saving…", and could not be left, until every
  // list on screen had been read again.
  it("is done with the answer, whatever is read again after it", () => {
    for (const [file, source] of sources) {
      const waits = source.match(/\bawait (?:\w+\.)?(?:wrote|written)\(/g);
      expect([file, waits]).toEqual([file, null]);
    }
  });

  // The failure: "Choose a job." over the button, with a job chosen.
  it("drops why it was not saved at the first change to any of its fields", () => {
    expect(forms.map(([file]) => file).sort()).toEqual([
      "app/(tabs)/invoices/[id].tsx",
      "app/(tabs)/schedule.tsx",
      "ui/add-shift.tsx",
      "ui/person-sheet.tsx",
    ]);
    const fields = forms.flatMap(([file, source]) =>
      ["Choice", "Stepper", "TimeStepper", "WeekSteps", "DayStrip", "Field"]
        .flatMap((name) => tags(source, name))
        .map((tag) => [file, /testID=\W*([\w-]+)/.exec(tag)![1]!, tag] as const)
        // The page's own week and day are no field of a form.
        .filter(([, id]) => !id.startsWith("schedule-")),
    );
    expect(fields.length).toBeGreaterThan(15);
    for (const [file, id, tag] of fields) {
      const drops = /[pP]roblem\(null\)|\bchange\(|\btouch\(/.test(tag);
      expect([file, id, drops]).toEqual([file, id, true]);
    }
  });

  // The failure: a payment's said "What you chose stays here." and had no way to sign in.
  it("has Sign in again at its foot once the sign-in has ended", () => {
    for (const [file, source] of forms) {
      for (const tag of tags(source, "SheetPage")) {
        const id = /testID="([^"]+)"/.exec(tag)?.[1];
        const way = !/\bform=/.test(tag) || tag.includes("...ended");
        expect([file, id, way]).toEqual([file, id, true]);
      }
    }
  });

  // The failure: the two lines came with the choice, and moved the jobs under the finger.
  it("asks for the job of a move from the start, in the room of what it will say", () => {
    const [, move] = pages.find(([, tag]) => tag.includes('testID="move-sheet"'))!;
    expect(move).toContain("t.crew.form.pickJob");
    expect(move).toMatch(/\broom: /);
  });
});
