// The marks on a stretch on the clock, worked out from the folded ledger. Pure: no database.
import { describe, expect, it } from "vitest";

import { LONG_STRETCH_HOURS } from "../../src/contract/clock";
import { foldSessions, type LaborEvent } from "../../src/labor/fold";
import { marksOf } from "../../src/labor/marks";
import { at, builder, HOUR, JOB_B, MINUTE } from "./events";

const marks = (ledger: LaborEvent[]) => foldSessions(ledger).map(marksOf);
const IN = at("08:00");
const after = (ms: number) => new Date(IN.getTime() + ms);

describe("marksOf", () => {
  it("marks a stretch of more than twelve hours, its breaks included, and not one of exactly twelve", () => {
    expect(LONG_STRETCH_HOURS).toBe(12);
    const stretch = (ms: number) => {
      const ev = builder();
      return marks([ev("started", IN), ev("ended", after(ms))]);
    };
    expect(stretch(12 * HOUR)).toEqual([[]]);
    expect(stretch(12 * HOUR + 1)).toEqual([["long_stretch"]]);
    // Eleven and a half hours worked around an hour's break.
    const ev = builder();
    const withBreak = [
      ev("started", IN),
      ev("paused", after(4 * HOUR)),
      ev("resumed", after(5 * HOUR)),
      ev("ended", after(12 * HOUR + 30 * MINUTE)),
    ];
    expect(marks(withBreak)).toEqual([["long_stretch"]]);
  });

  it("marks a clock-out that came while a break was running, and not one after the break's end", () => {
    const ev = builder();
    const start = ev("started", IN);
    const pause = ev("paused", after(4 * HOUR));
    const end = ev("ended", after(7 * HOUR));
    expect(marks([start, pause, end])).toEqual([["ended_on_break"]]);
    expect(marks([start, pause, ev("resumed", after(5 * HOUR)), end])).toEqual([[]]);
  });

  it("marks nothing while the clock-out has not come, however long ago the clock-in", () => {
    const ev = builder();
    const start = ev("started", IN);
    const pause = ev("paused", after(20 * HOUR));
    expect(marks([start])).toEqual([[]]);
    expect(marks([start, pause])).toEqual([[]]);
    expect(marks([start, pause, ev("resumed", after(30 * HOUR))])).toEqual([[]]);
  });

  it("follows the entries as corrected: a clock-out replaced or voided marks nothing more", () => {
    const ev = builder();
    const start = ev("started", IN);
    const pause = ev("paused", after(4 * HOUR));
    const morning = ev("ended", after(23 * HOUR));
    const recorded = [start, pause, morning];
    expect(marks(recorded)).toEqual([["ended_on_break", "long_stretch"]]);
    // The office ends the break and puts the clock-out where it was.
    const next = { server: after(24 * HOUR) };
    const resumed = ev("resumed", after(4 * HOUR + 30 * MINUTE), next);
    const fixed = ev("ended", after(8 * HOUR), { ...next, corrects: morning.id });
    expect(marks([...recorded, resumed, fixed])).toEqual([[]]);
    // One later that makes the stretch long marks it, whatever the phone had recorded.
    const longer = ev("ended", after(13 * HOUR), {
      server: after(25 * HOUR),
      corrects: morning.id,
    });
    expect(marks([...recorded, resumed, fixed, longer])).toEqual([["long_stretch"]]);
    const gone = ev("voided", after(26 * HOUR), { voids: start.id });
    expect(marks([...recorded, gone])).toEqual([[]]);
  });

  it("judges each stretch of a change of job by itself", () => {
    const ev = builder();
    expect(
      marks([
        ev("started", IN),
        ev("ended", after(7 * HOUR)),
        ev("started", after(7 * HOUR), { job: JOB_B }),
        ev("ended", after(14 * HOUR), { job: JOB_B }),
      ]),
    ).toEqual([[], []]);
  });

  it("measures the time that passed, not the wall clock, over the night the clocks go back", () => {
    const ev = builder();
    // 8 PM on October 31 to 8 AM on November 1 in New York: thirteen hours.
    const night = [
      ev("started", at("00:00", "2026-11-01")),
      ev("ended", at("13:00", "2026-11-01")),
    ];
    expect(marks(night)).toEqual([["long_stretch"]]);
  });
});
