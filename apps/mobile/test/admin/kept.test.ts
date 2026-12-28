// The admin's kept reads: one answer per read, shared by every screen that shows it, kept
// with the time it arrived, read again behind it, and never cleared by a failed read.
import { describe, expect, it } from "vitest";

import {
  bandCounts,
  cardWords,
  changedBy,
  createKept,
  FRESH_MS,
  greyedWhy,
  READS,
  signedAs,
  underSignIn,
} from "../../src/admin/kept";
import { en } from "../../src/i18n/en";
import { es } from "../../src/i18n/es";
import { hearing } from "../../src/sync/failures";

// A clock the test moves, and a read whose answers the test hands out one at a time.
function rig() {
  let t = 1_000_000;
  const kept = createKept(() => t);
  const calls: { resolve: (v: string) => void; reject: (e: Error) => void }[] = [];
  const fetch = () =>
    new Promise<string>((resolve, reject) => calls.push({ resolve, reject }));
  const tick = (ms: number) => (t += ms);
  const settle = () => new Promise((r) => setTimeout(r, 0));
  return { kept, calls, fetch, tick, settle, now: () => t };
}

describe("a kept read", () => {
  it("starts empty, and reads once when two screens ask at once", async () => {
    const { kept, calls, fetch, settle } = rig();
    expect(kept.get("a")).toMatchObject({ value: null, at: null, reading: false });
    const one = kept.read("a", fetch);
    const two = kept.read("a", fetch);
    expect(calls).toHaveLength(1);
    expect(kept.get("a").reading).toBe(true);
    calls[0]!.resolve("first");
    await Promise.all([one, two]);
    await settle();
    expect(kept.get("a")).toMatchObject({
      value: "first",
      reading: false,
      failed: false,
    });
  });

  it("is fresh for 30 seconds: no call inside them, one after", async () => {
    const { kept, calls, fetch, tick, now } = rig();
    const first = kept.read("a", fetch);
    calls[0]!.resolve("first");
    await first;
    expect(kept.get("a").at).toBe(now());
    tick(FRESH_MS - 1);
    await kept.read("a", fetch);
    expect(calls).toHaveLength(1);
    tick(1);
    void kept.read("a", fetch);
    expect(calls).toHaveLength(2);
    // Shown at once while it reads behind it.
    expect(kept.get("a")).toMatchObject({ value: "first", reading: true });
  });

  it("reads inside the 30 seconds when asked to", async () => {
    const { kept, calls, fetch } = rig();
    const first = kept.read("a", fetch);
    calls[0]!.resolve("first");
    await first;
    void kept.read("a", fetch, { force: true });
    expect(calls).toHaveLength(2);
  });

  it("keeps the last answer and its time when a read fails", async () => {
    const { kept, calls, fetch, tick } = rig();
    const first = kept.read("a", fetch);
    calls[0]!.resolve("first");
    await first;
    const at = kept.get("a").at;
    tick(FRESH_MS);
    const second = kept.read("a", fetch);
    calls[1]!.reject(new Error("offline"));
    await second;
    expect(kept.get("a")).toMatchObject({ value: "first", at, failed: true });
    // A later answer clears the failure.
    const third = kept.read("a", fetch, { force: true });
    calls[2]!.resolve("third");
    await third;
    expect(kept.get("a")).toMatchObject({ value: "third", failed: false });
  });

  it("never lets an older answer land over a newer one", async () => {
    const { kept, calls, fetch } = rig();
    void kept.read("a", fetch);
    void kept.invalidate(() => true);
    // The first read's fetcher was kept, so the invalidation read again.
    expect(calls).toHaveLength(2);
    calls[1]!.resolve("newer");
    await new Promise((r) => setTimeout(r, 0));
    calls[0]!.resolve("older");
    await new Promise((r) => setTimeout(r, 0));
    expect(kept.get("a").value).toBe("newer");
    expect(kept.get("a").reading).toBe(false);
  });

  it("marks what a write changed stale, and reads it again at once", async () => {
    const { kept, calls, fetch } = rig();
    const a = kept.read("a", fetch);
    const b = kept.read("b", fetch);
    calls[0]!.resolve("a1");
    calls[1]!.resolve("b1");
    await Promise.all([a, b]);
    const again = kept.invalidate((key) => key === "a");
    expect(kept.get("a").stale).toBe(true);
    expect(kept.get("b").stale).toBe(false);
    expect(calls).toHaveLength(3);
    calls[2]!.resolve("a2");
    await again;
    expect(kept.get("a")).toMatchObject({ value: "a2", stale: false });
  });

  it("reads nothing for a write that changed a read no screen has made", async () => {
    const { kept, calls } = rig();
    await kept.invalidate(() => true);
    expect(calls).toHaveLength(0);
    expect(kept.get("a").value).toBeNull();
  });

  it("forgets everything on clear, and drops an answer still in the air", async () => {
    const { kept, calls, fetch } = rig();
    const first = kept.read("a", fetch);
    kept.clear();
    calls[0]!.resolve("someone else's");
    await first;
    expect(kept.get("a")).toMatchObject({ value: null, at: null, reading: false });
  });

  it("tells its listeners of each change, and gives the same view while nothing changed", async () => {
    const { kept, calls, fetch } = rig();
    let heard = 0;
    const stop = kept.subscribe(() => (heard += 1));
    const view = kept.get("a");
    expect(kept.get("a")).toBe(view);
    const first = kept.read("a", fetch);
    calls[0]!.resolve("first");
    await first;
    expect(heard).toBeGreaterThanOrEqual(2);
    const now = kept.get("a");
    expect(kept.get("a")).toBe(now);
    stop();
    kept.clear();
    expect(heard).toBeGreaterThanOrEqual(2);
  });
});

describe("the answers kept", () => {
  it("are given for every read a match names, and none never answered", async () => {
    const { kept, calls, fetch } = rig();
    const a = kept.read(READS.week("2026-12-07"), fetch);
    const b = kept.read(READS.week("2026-12-14"), fetch);
    void kept.read(READS.today, fetch);
    void kept.read(READS.week("2026-12-21"), fetch);
    calls[0]!.resolve("w1");
    calls[1]!.resolve("w2");
    await Promise.all([a, b]);
    expect(kept.all((key) => key.startsWith("shift.week:")).sort()).toEqual(["w1", "w2"]);
  });
});

describe("whose answers are kept", () => {
  const signedIn = "admin";
  it("are still theirs when the first pull names the person", () => {
    expect(signedAs({ signedIn, person: null }, signedIn, "a")).toEqual({
      other: false,
      now: { signedIn, person: "a" },
    });
  });

  it("are someone else's when a pull names another person, or the session changes", () => {
    expect(signedAs({ signedIn, person: "a" }, signedIn, "b").other).toBe(true);
    expect(signedAs({ signedIn, person: "a" }, "worker", null)).toEqual({
      other: true,
      now: { signedIn: "worker", person: null },
    });
  });

  it("stay theirs while no pull names anyone", () => {
    expect(signedAs({ signedIn, person: "a" }, signedIn, null)).toEqual({
      other: false,
      now: { signedIn, person: "a" },
    });
  });
});

describe("what a write changes", () => {
  it("names today's answer and the weeks for a shift's writes", () => {
    for (const write of ["add", "edit", "remove", "endEarly", "move"] as const) {
      const match = changedBy(write);
      expect(match(READS.today)).toBe(true);
      expect(match(READS.week("2026-12-14"))).toBe(true);
      expect(match(READS.people)).toBe(false);
      expect(match(READS.invoices)).toBe(false);
      expect(match(READS.invoice("x"))).toBe(false);
    }
  });

  it("names the invoice list, its figures, every invoice and today's money for a payment", () => {
    const match = changedBy("pay");
    for (const key of [READS.invoices, READS.totals, READS.invoice("x"), READS.today])
      expect([key, match(key)]).toEqual([key, true]);
    expect(match(READS.week("2026-12-14"))).toBe(false);
    expect(match(READS.people)).toBe(false);
  });

  it("names the invoice list and every invoice for an email, whose Not sent it ends", () => {
    const match = changedBy("send");
    expect(match(READS.invoices)).toBe(true);
    expect(match(READS.invoice("x"))).toBe(true);
    expect(match(READS.totals)).toBe(false);
    expect(match(READS.today)).toBe(false);
  });

  it("names today's answer alone for a jobsite's location", () => {
    const match = changedBy("locate");
    expect(match(READS.today)).toBe(true);
    expect(match(READS.week("2026-12-14"))).toBe(false);
  });
});

describe("an admin's own details", () => {
  it("are a kept read, and the one a change to them marks stale", () => {
    const match = changedBy("profile");
    expect(match(READS.me)).toBe(true);
    expect(match(READS.today)).toBe(false);
    expect(match(READS.week("2026-12-14"))).toBe(false);
    // No other write touches them.
    for (const write of ["add", "move", "locate", "pay", "send"] as const) {
      expect(changedBy(write)(READS.me)).toBe(false);
    }
  });
});

describe("the day's counts on an admin's band", () => {
  const said = (counts: Parameters<typeof bandCounts>[0]) =>
    bandCounts(counts, en.crew.status)?.map(({ value, word }) => `${value} ${word}`);

  it("are who is on the clock, a break among them, who is late and who is expected", () => {
    const counts = { working: 2, break: 1, late: 1, expected: 4, done: 0 };
    expect(said(counts)).toEqual(["3 On the clock", "1 Late", "4 Expected"]);
  });

  it("keep the first three at nought, and count who is done once anybody is", () => {
    const none = { working: 0, break: 0, late: 0, expected: 0, done: 0 };
    expect(said(none)).toEqual(["0 On the clock", "0 Late", "0 Expected"]);
    expect(said({ ...none, done: 2 })).toEqual([
      "0 On the clock",
      "0 Late",
      "0 Expected",
      "2 Done",
    ]);
  });

  it("are not known before the day's answer has come", () => {
    expect(bandCounts(null, en.crew.status)).toBeNull();
  });
});

describe("the card over an admin's screen that could not be read", () => {
  // The admin's reads as the screens make them (kept-provider.tsx): through `heard`.
  it("tells a refused sign-in from no answer", async () => {
    const { kept, calls, fetch } = rig();
    let refused = false;
    const heard = hearing((word) => (refused = word === "refused"));
    const read = () => heard(fetch());
    const first = kept.read("a", read);
    calls[0]!.reject(new Error("offline"));
    await first;
    expect([kept.get("a").failed, refused]).toEqual([true, false]);
    const second = kept.read("a", read);
    calls[1]!.reject(Object.assign(new Error("x"), { data: { code: "UNAUTHORIZED" } }));
    await second;
    expect([kept.get("a").failed, refused]).toEqual([true, true]);
    // No signal after that says nothing new of the sign-in; an answer clears both.
    const third = kept.read("a", read);
    calls[2]!.reject(new Error("offline"));
    await third;
    expect([kept.get("a").failed, refused]).toEqual([true, true]);
    const fourth = kept.read("a", read);
    calls[3]!.resolve("back");
    await fourth;
    expect([kept.get("a").failed, refused]).toEqual([false, false]);
  });

  // A cycle hears the refusal each minute; a screen with no read due for a while, as Schedule
  // is after one, must not go on as if it could still be read and written.
  it("stands over each screen once the sign-in is refused, whichever call heard it", () => {
    const read = { value: "week", at: 1, reading: false, failed: false, stale: false };
    expect(underSignIn(read, true)).toEqual({ ...read, failed: true });
    expect(underSignIn(read, false)).toEqual(read);
    const unreached = { ...read, failed: true };
    expect(underSignIn(unreached, false)).toEqual(unreached);
  });

  const now = Date.UTC(2026, 11, 14, 20, 45);
  const AN_HOUR_AGO = now - 60 * 60_000;
  const YESTERDAY = now - 24 * 60 * 60_000;
  // Intl writes a no-break space before "PM", and the catalogs hold a time to one line.
  const words = (
    language: "en" | "es",
    at: number | null,
    { refused = false, online }: { refused?: boolean; online: boolean | null },
  ) => {
    const t = language === "en" ? en : es;
    const { first, rest } = cardWords(
      {
        refused,
        online,
        at,
        now,
        timeZone: "America/New_York",
        language,
        nothing: t.adminToday.offline,
      },
      t,
    );
    return (first === null ? rest : `${first} ${rest}`).replace(/[\u00a0\u202f]/g, " ");
  };

  const OFF = { online: false };
  const ON = { online: true };
  const UNSAID = { online: null };

  it("blames the connection while the phone has none, as of when it was read", () => {
    expect(words("en", AN_HOUR_AGO, OFF)).toBe(
      "No connection. This is how it stood at 2:45 PM. It reads again when this phone reaches the office.",
    );
    // One period after "p. m.", as every Spanish sentence that ends in a time.
    expect(words("es", AN_HOUR_AGO, OFF)).toBe(
      "Sin conexión. Así estaba a las 2:45 p. m. Se vuelve a leer cuando este teléfono llegue a la oficina.",
    );
    expect(words("es", YESTERDAY, OFF)).toBe(
      "Sin conexión. Así estaba el dom, 13 dic a las 3:45 p. m. Se vuelve a leer cuando este teléfono llegue a la oficina.",
    );
  });

  // The failure: with four bars of signal and the office's system down, the card said "No
  // connection.", and the admin went looking for one.
  it("says the office's system did not answer a phone that has a connection", () => {
    expect(words("en", AN_HOUR_AGO, ON)).toBe(
      "The office's system did not answer. This is how it stood at 2:45 PM.",
    );
    expect(words("es", AN_HOUR_AGO, ON)).toBe(
      "El sistema de la oficina no respondió. Así estaba a las 2:45 p. m.",
    );
    expect(words("en", YESTERDAY, ON)).toBe(
      "The office's system did not answer. This is how it stood on Sun, Dec 13 at 3:45 PM.",
    );
    expect(words("es", YESTERDAY, ON)).toBe(
      "El sistema de la oficina no respondió. Así estaba el dom, 13 dic a las 3:45 p. m.",
    );
  });

  it("says no more than that before the phone has told whether it has one", () => {
    for (const language of ["en", "es"] as const) {
      expect(words(language, AN_HOUR_AGO, UNSAID)).toBe(words(language, AN_HOUR_AGO, ON));
    }
  });

  // The failure: with the office's system down, an invoice never read said "An invoice needs a
  // connection" over a button that said the system did not answer.
  it("with nothing kept asks for a connection only of a phone that has none", () => {
    expect(words("en", null, OFF)).toBe(en.adminToday.offline);
    expect(words("es", null, OFF)).toBe(es.adminToday.offline);
    for (const reading of [ON, UNSAID]) {
      expect(words("en", null, reading)).toBe(
        "The office's system did not answer. Nothing is shown until it does.",
      );
      expect(words("es", null, reading)).toBe(
        "El sistema de la oficina no respondió. No se muestra nada hasta que responda.",
      );
    }
  });

  it("gives what follows from its reason to the button it greys", () => {
    const why = (refused: boolean, online: boolean | null, t = en) =>
      greyedWhy({ refused, online }, t);
    expect(why(false, false)).toBe("A change needs a connection.");
    expect(why(false, false, es)).toBe("Un cambio necesita conexión.");
    expect(why(false, true)).toBe("A change needs the system's answer.");
    expect(why(false, null, es)).toBe("Un cambio necesita respuesta del sistema.");
    for (const online of [true, false, null]) {
      expect(why(true, online)).toBe(en.today.nothingLoaded.signIn);
      expect(why(true, online, es)).toBe(es.today.nothingLoaded.signIn);
    }
  });

  it("says the sign-in was refused, never a connection, with an answer kept or none", () => {
    const refused = { refused: true, online: true };
    expect(words("en", AN_HOUR_AGO, refused)).toBe(
      "The office's system did not accept this sign-in. This is how it stood at 2:45 PM.",
    );
    expect(words("es", AN_HOUR_AGO, refused)).toBe(
      "El sistema de la oficina no aceptó este inicio de sesión. Así estaba a las 2:45 p. m.",
    );
    expect(words("en", YESTERDAY, refused)).toContain("Sun, Dec 13");
    for (const at of [AN_HOUR_AGO, YESTERDAY, null]) {
      for (const online of [true, false, null]) {
        const said = (language: "en" | "es") =>
          words(language, at, { refused: true, online });
        expect(said("en")).toMatch(/did not accept this sign-in/);
        expect(said("en")).not.toMatch(/connection|reaches|did not answer/);
        expect(said("es")).toMatch(/no aceptó este inicio de sesión/);
        expect(said("es")).not.toMatch(/conexión|llegue|no respondió/);
      }
    }
  });
});
