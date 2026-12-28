// What a worker's three pages say (worker-today.tsx, week-screen.tsx, worker-me.tsx), as
// markup, from a pull made here: the state beside Today's title, once or not at all, and the
// words of a break, of the clock off, of a shift still to come and of a clock left on since
// an earlier day; Week's sums and what stands for one; who changes what Me shows.
import type { PullOutput } from "@trader/api/contract";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { WorkerMe } from "../src/app/(office)/settings/worker-me";
import { WorkerToday } from "../src/app/(office)/today/worker-today";
import { WeekScreen } from "../src/app/(office)/week/week-screen";
import { formatters } from "../src/app/format";
import { en } from "../src/app/i18n/en";
import { es } from "../src/app/i18n/es";

// Each read answers with what `answers` holds for it, and the words are the chosen catalog's.
const given = vi.hoisted(() => ({
  answers: {} as Record<string, unknown>,
  language: "en" as "en" | "es",
}));
vi.mock("../src/app/i18n", () => ({
  useStrings: () => {
    const t = given.language === "en" ? en : es;
    return {
      t,
      language: given.language,
      f: formatters(given.language, t),
      setLanguage: () => undefined,
    };
  },
}));
vi.mock("../src/app/trpc", () => {
  const read = (path: string) => ({ queryOptions: () => ({ path }) });
  return {
    useTRPC: () => ({
      me: { get: read("me.get") },
      company: { get: read("company.get") },
      sync: { pull: read("sync.pull") },
    }),
  };
});
vi.mock("../src/app/use-role", () => ({ useRole: () => "worker" }));
vi.mock("@tanstack/react-query", () => ({
  useQuery: ({ path }: { path: string }) => ({
    data: given.answers[path],
    isPending: false,
    isError: false,
    error: null,
    dataUpdatedAt: 0,
    refetch: () => undefined,
  }),
}));

// Vitest reads a component's JSX as `React.createElement`; Next's build needs no such name.
beforeAll(() => void vi.stubGlobal("React", React));
afterAll(() => void vi.unstubAllGlobals());
beforeEach(() => {
  given.language = "en";
});

const at = (day: string, time: string) => new Date(`${day}T${time}:00-05:00`);
const TODAY = "2026-11-17";
const job = (id: string, name: string) => ({
  id,
  name,
  address: "12 Elm St, Providence",
  notes: null,
  place: null,
});
const ELM = job("01900000-0000-7000-8000-00000000000a", "Elm house");
const OAK = job("01900000-0000-7000-8000-00000000000b", "Oak school");
let ids = 0;
const nextId = () => `01900000-0000-7000-8000-${String(++ids).padStart(12, "0")}`;

type Session = PullOutput["sessions"][number];
const session = (
  day: string,
  start: string,
  end: string | null,
  over: Partial<Session> = {},
): Session => ({
  rootEventId: nextId(),
  jobId: ELM.id,
  workDate: day,
  startedAt: at(day, start),
  endedAt: end === null ? null : at(day, end),
  state: end === null ? "working" : "ended",
  workedMs: end === null ? 0 : at(day, end).getTime() - at(day, start).getTime(),
  breakMs: 0,
  voided: false,
  ...over,
});
const shift = (day: string, start: string, end: string, on = ELM) => ({
  id: nextId(),
  workDate: day,
  start,
  end,
  job: on,
  locked: false,
});

const pull = (over: Partial<PullOutput> = {}): PullOutput => ({
  serverNow: at(TODAY, "12:00"),
  me: { id: nextId(), role: "worker", name: "Luis Herrera" },
  company: { name: "Co", timezone: "America/New_York", phone: "+14015550100" },
  scheduleEnforced: true,
  locationStamps: true,
  arrivalOffer: false,
  shifts: [],
  jobs: [
    { ...ELM, status: "open" },
    { ...OAK, status: "open" },
  ],
  sessions: [],
  events: [],
  ...over,
});

// The page as a person reads it: a tag is a space, and a space that does not break is one.
const words = (html: string) =>
  html
    // A place a word may break at is no space.
    .replace(/<wbr\/?>/g, "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/[\s\u00a0\u202f]+/g, " ")
    .trim();
const drawn = (screen: React.ComponentType) =>
  renderToStaticMarkup(React.createElement(screen));
const today = (data: PullOutput) => {
  given.answers = { "sync.pull": data };
  const html = drawn(WorkerToday);
  const [band = "", page = ""] = html.split('<div class="_column');
  return { band: words(band), page: words(page), html };
};
const week = (data: PullOutput) => {
  given.answers = { "sync.pull": data };
  return drawn(WeekScreen);
};

describe("a worker's Today", () => {
  const ON = shift(TODAY, "07:00", "15:30");

  it("says the state once, beside the title, and since when and the shift under the job", () => {
    const { band, page } = today(
      pull({ shifts: [ON], sessions: [session(TODAY, "05:46", null)] }),
    );
    expect(band).toBe("Today On the clock Worked today 6 h 14 min");
    expect(page).toContain(
      "Elm house Since 5:46 AM · Your shift: 7:00 AM–3:30 PM Address 12 Elm St, Providence",
    );
    expect(page).toContain("Notes from the office No notes for this job.");
    expect(page).not.toContain("On the clock");
  });

  it("on a break, says so and that the time is the clock's", () => {
    const { band, page } = today(
      pull({ sessions: [session(TODAY, "07:00", null, { state: "paused" })] }),
    );
    expect(band).toContain("Today On a break");
    expect(page).toContain("Elm house On the clock since 7:00 AM Address");
    expect(page).not.toContain("break");
  });

  it("off the clock, has no state beside the title and says it once on the page", () => {
    const now = today(pull({ shifts: [ON] }));
    expect(now.band).toBe("Today Worked today 0 h 00 min");
    expect(now.page).toMatch(
      /^[^A-Z]*You are off the clock\. Elm house Your shift: 7:00 AM–3:30 PM Address/,
    );
    expect(now.page.match(/off the clock/gi)).toHaveLength(1);
    const over = today(pull({ shifts: [shift(TODAY, "06:00", "10:00")] })).page;
    expect(over).toContain("You are off the clock. You have no more shifts today.");
    expect(over).not.toContain("Address");
    expect(today(pull()).page).toContain(
      "You are off the clock. You have no shift today.",
    );
  });

  it("off the clock with a later shift, says where and when over that job's card", () => {
    const later = pull({ shifts: [shift(TODAY, "14:00", "18:00", OAK)] });
    expect(today(later).page).toContain(
      "You are off the clock. Your next shift is at Oak school at 2:00 PM. Oak school Your shift: 2:00–6:00 PM",
    );
    given.language = "es";
    expect(today(later).page).toContain(
      "No estás trabajando. Tu próximo turno es en Oak school a las 2:00 p. m. Oak school",
    );
  });

  it("on the clock since an earlier day, warns and gives the time with its day", () => {
    const left = pull({ sessions: [session("2026-11-16", "07:04", null)] });
    const { band, page } = today(left);
    expect(band).toContain("Today On the clock");
    expect(page).toContain(
      "You are still on the clock at Elm house from Mon, Nov 16. Clock out on the phone.",
    );
    expect(page).toContain("Elm house Since Mon, Nov 16, 7:04 AM Address");
    given.language = "es";
    expect(today(left).page).toContain("Desde el lun, 16 nov, a las 7:04 a. m.");
  });

  it("offers the office's WhatsApp where it has a number, and the app in a sentence", () => {
    const { page, html } = today(pull());
    expect(page).toContain("Message the office Message the office on WhatsApp");
    expect(html).toContain('href="https://wa.me/14015550100"');
    expect(page).toMatch(
      /You clock in and out in the TRADER app on your phone\. Get the app$/,
    );
    expect(html).toMatch(/<a [^>]*href="\/get"[^>]*>Get the app<\/a>/);
    expect(html).not.toContain("<button");
    const none = pull({ company: { name: "Co", timezone: "UTC", phone: null } });
    expect(today(none).page).not.toContain("Message the office");
  });
});

describe("a worker's Week", () => {
  it("sums a week it holds whole, and calls the one it does not a part", () => {
    const text = words(
      week(
        pull({
          sessions: [
            session("2026-11-06", "07:00", "15:00"),
            session("2026-11-10", "07:00", "15:00"),
            session("2026-11-12", "07:00", "14:30"),
          ],
        }),
      ),
    );
    expect(text).toContain(
      "Nov 9 – 15 15 h 30 min Thu, Nov 12 7 h 30 min Elm house 7:00 AM–2:30 PM Tue, Nov 10 8 h 00 min",
    );
    expect(text).toContain("Nov 4 – 8 Part of a week Fri, Nov 6 8 h 00 min");
    expect(text).toContain("Nothing scheduled. Ask the office.");
  });

  it("says a day's hours once, and with two entries each one's and their sum", () => {
    const two = week(
      pull({
        sessions: [
          session("2026-11-12", "07:00", "11:30"),
          session("2026-11-12", "12:00", "15:00", { jobId: OAK.id }),
        ],
      }),
    );
    expect(words(two)).toContain(
      "Thu, Nov 12 7 h 30 min in all Oak school 12:00–3:00 PM 3 h 00 min Elm house 7:00–11:30 AM 4 h 30 min",
    );
    const one = words(
      week(pull({ sessions: [session("2026-11-12", "07:00", "11:30")] })),
    );
    // The week's sum and the day's.
    expect(one.match(/4 h 30 min/g)).toHaveLength(2);
    expect(one).not.toContain("in all");
  });

  it("writes the date of an end on another day, and that a clock is still on", () => {
    const text = words(
      week(
        pull({
          sessions: [
            session("2026-11-12", "22:00", null, {
              endedAt: at("2026-11-13", "02:00"),
              state: "ended",
              workedMs: 4 * 3_600_000,
            }),
            session(TODAY, "07:00", null),
          ],
        }),
      ),
    );
    expect(text).toContain("10:00 PM–Nov 13, 2:00 AM");
    expect(text).toContain("Tue, Nov 17 5 h 00 min Elm house 7:00 AM–On the clock");
  });

  it("lists the shifts from today on in one card, today named", () => {
    const html = week(
      pull({
        shifts: [
          shift(TODAY, "07:00", "15:30"),
          shift("2026-11-18", "13:00", "17:00", OAK),
          shift("2026-11-18", "07:00", "11:00"),
        ],
      }),
    );
    expect(words(html)).toContain(
      "Today · Tue, Nov 17 Elm house 7:00 AM–3:30 PM 12 Elm St, Providence Wed, Nov 18 Elm house 7:00–11:00 AM 12 Elm St, Providence Oak school 1:00–5:00 PM",
    );
    expect(html.match(/<ul class="_list/g)).toHaveLength(1);
  });
});

describe("a worker's Me", () => {
  const me = (email: string | null) => {
    given.answers = {
      "me.get": {
        role: "worker",
        name: "Luis Herrera",
        signInPhone: "+14015550101",
        email,
      },
      "sync.pull": pull(),
    };
    return drawn(WorkerMe);
  };

  it("gives the record as facts, and one sentence for who changes them", () => {
    const html = me("luis@demo.invalid");
    expect(words(html)).toContain(
      "How you sign in Name Luis Herrera Sign-in number (401) 555-0101 Your sign-in code is sent here. Email luis@demo.invalid The office changes your name, number and email. Language",
    );
    expect(html).not.toMatch(/<input|<button|<form/);
  });

  it("names no email to somebody who has none", () => {
    expect(words(me(null))).toContain(
      "Your sign-in code is sent here. The office changes your name and number. Language",
    );
    given.language = "es";
    expect(words(me(null))).toContain("La oficina cambia tu nombre y tu número. Idioma");
  });
});
