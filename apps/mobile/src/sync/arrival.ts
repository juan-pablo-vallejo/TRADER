// The clock by notification: an offer, never an entry. `decide` is the one decision of which
// jobsites the phone watches and which offer it shows, sets for later or takes away; `decideTap`
// what a tap on an offer records. Both are pure: the snapshot of the last pull, the clock's
// state and the records as clock.ts reads them from the phone, what this feature kept on the
// phone, what is turned on, and the time, all passed in. Nothing here writes an entry: a tap
// that is confirmed by Face ID or fingerprint goes through the same capture() as Today's
// button (actOnTap below), at the moment of the confirmation, and arriving or leaving is
// never recorded and never leaves the phone.
//
// The shift offered is the one Today's button would offer now (clock.ts, offerAt), whether
// or not the company enforces the schedule: an offer always needs a scheduled shift, and two
// jobsites inside one radius make one offer. One arrival offer a shift: once anyone has
// clocked in on it, by an offer or by the button, none comes again. A wrong phone clock is
// judged as the button judges it; the server flags or refuses the entry as it does any other.
import {
  addDays,
  EARLY_MINUTES,
  instantNear,
  wallClock,
  type PullOutput,
  type Role,
} from "@trader/api/contract";

import { keySwitch, type Unavailable } from "../biometric-rules";
import type { Captured } from "./capture";
import { clockState, offerAt, type ClockState, type Tap } from "./clock";
import { readSnapshot, SNAPSHOT_KEY } from "./engine";
import type { OutboxRecord, Store } from "./types";

type Shift = PullOutput["shifts"][number];

// An iPhone watches 20 regions for an app at most, an Android 100 (Expo's Location page,
// read 2026-12-14): the lower holds for both.
export const MAX_REGIONS = 20;
// An offer made on arriving at a shift, or on leaving a job, is never shown twice inside
// this long, nor inside it after the end's offer showed for that job.
export const AGAIN_MS = 10 * 60_000;
const EARLY_MS = EARLY_MINUTES * 60_000;

// As expo-location's LocationRegion takes it; the identifier is the shift's id.
export type Region = {
  identifier: string;
  latitude: number;
  longitude: number;
  radius: number;
};

export type Act = "in" | "out";
// A notification the phone shows (`at` now or past) or has set for later (`at` ahead). Its
// id is the notification's identifier: one a shift to clock in, one a job for leaving it,
// and one a shift for its end. It names the person it was made for. `wall` is the shift's
// end, `HH:MM`, on the one made for that end, and null on one made for arriving or
// leaving. `plain`: the end said as a reminder that offers nothing, because another offer
// to clock out stands; a tap on it only opens Today.
export type Offer = {
  id: string;
  act: Act;
  shiftId: string;
  jobId: string;
  jobName: string;
  personId: string;
  at: number;
  wall: string | null;
  plain: boolean;
};
// What a notification carries back to the app when it is tapped.
export type OfferRef = { act: Act; shiftId: string; jobId: string; personId: string };

// What this feature keeps on the phone, per person: the regions it is inside, the
// notifications standing, when an offer last showed for each shift to clock in and each
// job to clock out (kept no longer than the ten minutes the rule needs), and the clock-in
// offers already used.
export type ArrivalKept = {
  inside: string[];
  offers: Offer[];
  shown: Record<string, number>;
  used: string[];
};
export const EMPTY_KEPT: ArrivalKept = { inside: [], offers: [], shown: {}, used: [] };

// What the phone holds of what the feature needs; whether it is on at all is the office's,
// and comes with the pull (`arrivalOffer`). `accepted`: the server has not refused this
// person's session; `background`: location allowed all the time, precisely, which is how
// the person allows it on this phone; `build`: this build carries the background permission
// at all; `strong`: the phone can confirm (strongEnough).
export type Enabled = {
  keyOn: boolean;
  accepted: boolean;
  background: boolean;
  build: boolean;
  strong: boolean;
};

export type ArrivalEvent =
  | { kind: "entered"; regionId: string }
  | { kind: "left"; regionId: string }
  // A pull landed, or the office's setting, the key, the permission or the clock changed.
  | { kind: "reconcile" };

// What the phone reports of a region, as an event, or null for no news. An iPhone handed a
// region it was already watching answers "inside" and then "unknown", and Expo's task calls
// every answer that is not "inside" an exit (expo-location 58.0.22's source,
// EXGeofencingTaskConsumer.m, read 2026-12-23): taken for leaving, it offered clock out to a
// person standing at the jobsite.
export function regionEvent(report: {
  regionId: string;
  entered: boolean;
  known: boolean;
}): ArrivalEvent | null {
  if (!report.known) return null;
  return { kind: report.entered ? "entered" : "left", regionId: report.regionId };
}

// `remove` takes an offer off the phone, shown or set for later.
export type Notice =
  | { do: "show"; offer: Offer }
  | { do: "schedule"; offer: Offer }
  | { do: "remove"; id: string };

export const offerId = (act: Act, o: { shiftId: string; jobId: string }) =>
  act === "in" ? `arrival-in:${o.shiftId}` : `arrival-out:${o.jobId}`;
const endId = (shiftId: string) => `arrival-end:${shiftId}`;
const usedKey = (act: Act, shiftId: string) => `${act}:${shiftId}`;
// What the ten minutes are counted by: a shift to clock in, a job to clock out, as the
// identifier is.
const shownKey = (act: Act, o: { shiftId: string; jobId: string }) =>
  act === "in" ? usedKey("in", o.shiftId) : `out:${o.jobId}`;

// On only where the last pull says the office has it on for this person (a worker whose
// taps are stamped: sync/pull.ts on the server), with the key and "Always" on, a session
// the server still takes, on a build that carries it and a phone that can confirm. The
// setting is the last pull's: a pull that never answered changes nothing, and an admin's
// Off reaches the phone with its next pull.
export function active(data: PullOutput | null, enabled: Enabled): boolean {
  return (
    data !== null &&
    data.me.role === "worker" &&
    data.locationStamps &&
    data.arrivalOffer &&
    enabled.keyOn &&
    enabled.accepted &&
    enabled.background &&
    enabled.build &&
    enabled.strong
  );
}

// Where the app writes what it last heard against the feature, for the task to read with no
// screen mounted (arrival.tsx): "key", the provider said the key no longer works; "session",
// the server refused this person's session.
export const heldKey = (me: string) => `arrival-held:${me}`;
export type Held = "key" | "session";

// The key as the provider answers for it. Clerk cannot tell before it has loaded, or when it
// could not be asked (biometrics.ts): that is no answer, and says neither that the key is
// here nor that it is gone. It then stands where this phone's key was made for this person
// and nothing known is held against it (`gone`), as the background task takes it below.
export function keyRead(input: {
  reason: Unavailable | null;
  keyFor: string | null;
  me: string;
  gone: boolean;
}): { on: boolean; gone: boolean } {
  if (input.reason === "environment_unavailable") {
    return { on: input.keyFor === input.me && !input.gone, gone: input.gone };
  }
  const on = keySwitch(input.reason, input.keyFor, input.me) === "on";
  return { on, gone: !on };
}

// What the phone holds, read with no screen mounted: the background task's reading. Whether
// the phone can confirm is the app's to read as it comes forward (arrival.tsx): a phone that
// cannot has no regions left for the task to wake for.
export function enabledFrom(reads: {
  me: string;
  keyFor: string | null;
  held: string | null;
  background: boolean;
  build: boolean;
}): Enabled {
  return {
    keyOn: reads.keyFor === reads.me && reads.held !== "key",
    accepted: reads.held !== "session",
    background: reads.background,
    build: reads.build,
    strong: true,
  };
}

// Geofencing needs location allowed all the time, and precise: an approximate one turns it
// off on either phone.
export const allowsGeofence = (
  always: { granted: boolean },
  fore: { ios?: { accuracy?: string }; android?: { accuracy?: string } },
): boolean =>
  always.granted &&
  fore.ios?.accuracy !== "reduced" &&
  fore.android?.accuracy !== "coarse";

const startOf = (s: Shift, zone: string) =>
  instantNear(s.workDate, s.start, zone).getTime();
const endOf = (s: Shift, zone: string) => instantNear(s.workDate, s.end, zone).getTime();

// Someone clocked in on this shift: the server locked it, or one of this phone's records not
// yet in the pull started its job inside its window.
function clockedIn(s: Shift, records: readonly OutboxRecord[], zone: string): boolean {
  if (s.locked) return true;
  const from = startOf(s, zone) - EARLY_MS;
  const to = endOf(s, zone);
  return records.some((r) => {
    const t = r.payload.clientTimestamp.getTime();
    return (
      r.standing !== "rejected" &&
      r.payload.type === "started" &&
      r.payload.jobId === s.job.id &&
      t >= from &&
      t < to
    );
  });
}

// Today's and tomorrow's shifts on the company's calendar whose job has a place, not over
// yet (or the one the clock is still on), nearest in time first, twenty at most.
export function regionsFor(data: PullOutput, clock: ClockState, now: number): Region[] {
  const zone = data.company.timezone;
  const today = wallClock(new Date(now), zone).day;
  const days = new Set([today, addDays(today, 1)]);
  return data.shifts
    .filter(
      (s) =>
        days.has(s.workDate) &&
        s.job.place !== null &&
        (endOf(s, zone) > now || (clock.status !== "off" && clock.jobId === s.job.id)),
    )
    .sort((a, b) => startOf(a, zone) - startOf(b, zone))
    .slice(0, MAX_REGIONS)
    .map((s) => ({
      identifier: s.id,
      latitude: s.job.place!.lat,
      longitude: s.job.place!.lng,
      radius: s.job.place!.radiusM,
    }));
}

// When an offer last showed is kept only while it can still hold the next one back: ten
// minutes, and for an arrival offer no longer than its shift's window.
function recentShown(
  shown: Record<string, number>,
  now: number,
  open: (key: string) => boolean,
): Record<string, number> {
  return Object.fromEntries(
    Object.entries(shown).filter(([k, t]) => now - t < AGAIN_MS && open(k)),
  );
}

export function decide(input: {
  event: ArrivalEvent;
  data: PullOutput | null;
  clock: ClockState;
  records: readonly OutboxRecord[];
  kept: ArrivalKept;
  enabled: Enabled;
  now: number;
}): { regions: Region[]; notices: Notice[]; kept: ArrivalKept } {
  const { event, data, clock, kept, now } = input;
  const removeAll = kept.offers.map((o): Notice => ({ do: "remove", id: o.id }));
  if (data === null || !active(data, input.enabled)) {
    return {
      regions: [],
      notices: removeAll,
      kept: {
        ...EMPTY_KEPT,
        shown: recentShown(kept.shown, now, () => true),
        used: kept.used,
      },
    };
  }
  const zone = data.company.timezone;
  const regions = regionsFor(data, clock, now);
  const watched = new Set(regions.map((r) => r.identifier));
  // Inside before this event: a leaving offer needs it. Registering a region the phone is
  // outside reports leaving it at once, on both phones.
  const wasInside = new Set(kept.inside);
  const inside = new Set(kept.inside);
  if (event.kind === "entered") inside.add(event.regionId);
  if (event.kind === "left") inside.delete(event.regionId);
  for (const regionId of inside) if (!watched.has(regionId)) inside.delete(regionId);

  const shiftOf = (shiftId: string) => data.shifts.find((s) => s.id === shiftId);
  const used = new Set(kept.used);
  const standing = (act: Act, shiftId: string) =>
    kept.offers.find((o) => o.act === act && o.shiftId === shiftId);
  // A new offer comes no sooner than `from`, nor sooner than ten minutes after the last.
  const offerFor = (
    act: Act,
    s: Shift,
    at: number,
    wall: string | null,
    plain: boolean,
  ): Offer => ({
    id: wall === null ? offerId(act, { shiftId: s.id, jobId: s.job.id }) : endId(s.id),
    act,
    shiftId: s.id,
    jobId: s.job.id,
    jobName: s.job.name,
    personId: data.me.id,
    at,
    wall,
    plain,
  });
  const make = (act: Act, s: Shift, from: number): Offer => {
    const last = kept.shown[shownKey(act, { shiftId: s.id, jobId: s.job.id })];
    return offerFor(
      act,
      s,
      last === undefined ? from : Math.max(from, last + AGAIN_MS),
      null,
      false,
    );
  };

  const wanted: Offer[] = [];
  const { day, minute } = wallClock(new Date(now), zone);
  if (clock.status === "off") {
    const offer = offerAt(data.shifts, day, minute);
    let target: { shift: Shift; from: number } | null = null;
    if (offer.kind === "eligible" && inside.has(offer.shift.id)) {
      target = { shift: offer.shift, from: now };
    } else if (offer.kind !== "eligible") {
      // Arrived before the window opens: the offer is set for its start.
      const early = data.shifts
        .filter((s) => s.workDate === day && inside.has(s.id))
        .map((s) => ({ shift: s, from: startOf(s, zone) - EARLY_MS }))
        .filter((c) => c.from > now)
        .sort((a, b) => a.from - b.from)[0];
      target = early ?? null;
    }
    if (
      target !== null &&
      !used.has(usedKey("in", target.shift.id)) &&
      !clockedIn(target.shift, input.records, zone)
    ) {
      wanted.push(
        standing("in", target.shift.id) ?? make("in", target.shift, target.from),
      );
    }
  } else if (clock.status === "working") {
    // On a break nothing here stands: the shift's end is then the plain reminder's
    // (reminders.ts). While working, every end of today's shifts on the clock's job has its
    // notification here, as the reminder of it always came, and leaving the jobsite has
    // one more. One of them at most is an offer to clock out; an end that is not the offer
    // is a plain reminder.
    const jobId = clock.jobId;
    const mine = kept.offers.filter((o) => o.act === "out" && o.jobId === jobId);
    const ends = data.shifts
      .filter((s) => s.workDate === day && s.job.id === jobId)
      .map((s) => ({
        shift: s,
        end: endOf(s, zone),
        had: mine.find((o) => o.wall !== null && o.shiftId === s.id),
      }))
      // An end that had passed before the clock ran on its job is not said late.
      .filter((e) => e.end > now || e.had !== undefined)
      .sort((a, b) => a.end - b.end);
    // The end that is the offer: the latest that has come and stands as one, else the next
    // ahead. One the office moved is made anew, shown at once when its new end has passed.
    const offered =
      ends.filter((e) => e.end <= now && e.had?.plain === false).at(-1) ??
      ends.find((e) => e.end > now);
    const ended =
      offered === undefined
        ? undefined
        : offered.had?.at === offered.end && !offered.had.plain
          ? offered.had
          : offerFor("out", offered.shift, offered.end, offered.shift.end, false);
    // Leaving the jobsite, having been inside it. Coming back inside takes that offer away.
    const atJob = [...inside].some((r) => shiftOf(r)?.job.id === jobId);
    let leaving: Offer | undefined;
    if (!atJob) {
      const gone =
        event.kind === "left" && wasInside.has(event.regionId)
          ? shiftOf(event.regionId)
          : undefined;
      leaving =
        mine.find((o) => o.wall === null) ??
        (gone !== undefined && gone.job.id === jobId
          ? make("out", gone, now)
          : undefined);
    }
    // The leaving offer whose time has come is the offer. One held back by the ten minutes
    // gives way to an end's offer that comes sooner or already stands.
    const offer =
      leaving === undefined
        ? ended
        : leaving.at <= now || ended === undefined || leaving.at < ended.at
          ? leaving
          : ended;
    if (offer !== undefined) wanted.push(offer);
    // Every other end: a plain reminder at its time, left standing once shown. An end's
    // offer that leaving took the place of goes: one offer stands at a time.
    for (const e of ends) {
      if (offer !== undefined && offer.wall !== null && offer.shiftId === e.shift.id) {
        continue;
      }
      const stands = e.had?.plain === true && e.had.at === e.end;
      if (stands && e.had !== undefined) wanted.push(e.had);
      else if (e.end > now) {
        wanted.push(offerFor("out", e.shift, e.end, e.shift.end, true));
      }
    }
  }

  // What to change on the phone: what is kept and no longer wanted is taken away, shown
  // or set for later, before what is wanted and not kept is shown or set. A notification
  // that takes another's place under its identifier is therefore always preceded by its
  // removal: the phone is never left to settle two requests of one identifier itself. (An
  // iPhone replaces a pending request with a new one of its identifier: Apple's page,
  // UNNotificationRequest identifier, read 2026-12-15. Android keeps the pending one when
  // another is shown at once: expo-notifications 58.1.9's source,
  // ExpoSchedulingDelegate.kt, read 2026-12-15.)
  const same = (a: Offer, b: Offer) =>
    a.id === b.id && a.at === b.at && a.plain === b.plain;
  const notices: Notice[] = [];
  for (const o of kept.offers) {
    if (!wanted.some((w) => same(w, o))) notices.push({ do: "remove", id: o.id });
  }
  for (const w of wanted) {
    if (kept.offers.some((o) => same(o, w))) continue;
    notices.push({ do: w.at <= now ? "show" : "schedule", offer: w });
  }
  // When each offer last showed: one set for later counts once its time has come, so one
  // taken away before then leaves the last real showing as it was. A plain reminder is no
  // offer and holds none back.
  const shown = { ...kept.shown };
  for (const o of [...kept.offers, ...wanted]) {
    const key = shownKey(o.act, o);
    if (!o.plain && o.at <= now) shown[key] = Math.max(shown[key] ?? 0, o.at);
  }
  // What is kept of shifts the pull no longer holds is let go; an arrival offer's time also
  // when its shift's window has closed.
  const known = new Set(data.shifts.map((s) => s.id));
  const shiftOfKey = (key: string) => key.slice(key.indexOf(":") + 1);
  const ofKnown = (key: string) => known.has(shiftOfKey(key));
  const open = (key: string) => {
    if (!key.startsWith("in:")) return true;
    const s = shiftOf(shiftOfKey(key));
    return s !== undefined && endOf(s, zone) > now;
  };
  return {
    regions,
    notices,
    kept: {
      inside: [...inside],
      offers: wanted,
      shown: recentShown(shown, now, open),
      used: kept.used.filter((key) => key.startsWith("in:") && ofKnown(key)),
    },
  };
}

// Why a tap recorded nothing. Today says it in one line, but for "paused" and "other": a tap
// then opens Today as a plain reminder does.
export type Reason =
  | "off"
  | "used"
  | "started"
  | "gone"
  | "closed"
  | "onClock"
  | "offClock"
  | "paused"
  | "other";
export type TapAct =
  | { do: "start"; jobId: string; shiftId: string }
  | { do: "end" }
  | { do: "nothing"; reason: Reason };

// Decided again at the tap, from the phone's state at that moment: an offer made for the
// person signed in, not used before, the shift still in the snapshot, nobody clocked in on
// it yet, its window open and the clock off to clock in; working (not on a break) at the
// offer's job to clock out.
export function decideTap(input: {
  offer: OfferRef;
  data: PullOutput | null;
  clock: ClockState;
  records: readonly OutboxRecord[];
  kept: ArrivalKept;
  enabled: Enabled;
  now: number;
}): TapAct {
  const { offer, data, clock, now } = input;
  const nothing = (reason: Reason): TapAct => ({ do: "nothing", reason });
  if (data === null) return nothing("off");
  if (offer.personId !== data.me.id) return nothing("other");
  if (!active(data, input.enabled)) return nothing("off");
  if (offer.act === "out") {
    if (clock.status === "off" || clock.jobId !== offer.jobId) return nothing("offClock");
    return clock.status === "paused" ? nothing("paused") : { do: "end" };
  }
  if (input.kept.used.includes(usedKey("in", offer.shiftId))) return nothing("used");
  const shift = data.shifts.find((s) => s.id === offer.shiftId);
  if (shift === undefined) return nothing("gone");
  if (clock.status !== "off") return nothing("onClock");
  if (clockedIn(shift, input.records, data.company.timezone)) return nothing("started");
  const { day, minute } = wallClock(new Date(now), data.company.timezone);
  const open = offerAt(data.shifts, day, minute);
  return open.kind === "eligible" && open.shift.id === shift.id
    ? { do: "start", jobId: shift.job.id, shiftId: shift.id }
    : nothing("closed");
}

// A clock-in offer, once used, is spent for its shift. A clock-out offer is not marked: a
// second tap on it already finds the clock off, and a mark would keep the same shift from
// offering it again after a clock-in following lunch. Nor is anything let go of here: the
// decision that follows the clock-out, off the clock, takes it off the phone, and with it
// every reminder of an end still set for later.
export const markUsed = (kept: ArrivalKept, offer: OfferRef): ArrivalKept =>
  offer.act === "out"
    ? kept
    : {
        ...kept,
        offers: kept.offers.filter((o) => o.id !== offerId("in", offer)),
        used: [...new Set([...kept.used, usedKey("in", offer.shiftId)])],
      };

// Kept in the phone's key-value table under the signed-in person: a second person on the
// phone starts with nothing. `askedKey`: this phone has shown the person the page once, so
// it does not open by itself again; whether the feature is on is never kept here.
export const keptKey = (me: string) => `arrival:${me}`;
export const askedKey = (me: string) => `arrival-asked:${me}`;

export async function readKept(store: Store, me: string): Promise<ArrivalKept> {
  const raw = await store.read(keptKey(me));
  if (raw === null) return EMPTY_KEPT;
  try {
    return { ...EMPTY_KEPT, ...(JSON.parse(raw) as Partial<ArrivalKept>) };
  } catch {
    return EMPTY_KEPT;
  }
}

// One turn after another on a store: what changes the kept state, the phone's regions or its
// notifications runs whole before the next begins, the sign-out's sweep among them
// (arrival-task.ts, stopArrival; reminders.tsx).
const queues = new WeakMap<Store, Promise<unknown>>();
export function inTurn<T>(store: Store, work: () => Promise<T>): Promise<T> {
  const next = (queues.get(store) ?? Promise.resolve()).then(work, work);
  queues.set(
    store,
    next.catch(() => undefined),
  );
  return next;
}

// The one writer of the kept state: read, changed and written in one turn, so the task's
// decision and a tap's "used" mark, which may run at once in one JavaScript runtime, never
// write over each other.
export function updateKept<T = void>(
  store: Store,
  me: string,
  change: (
    kept: ArrivalKept,
  ) => ArrivalKept | Promise<ArrivalKept> | Promise<[ArrivalKept, T]> | [ArrivalKept, T],
): Promise<T | undefined> {
  return inTurn(store, async () => {
    const answer = await change(await readKept(store, me));
    const [kept, result] = Array.isArray(answer) ? answer : [answer, undefined];
    await store.write(keptKey(me), JSON.stringify(kept));
    return result;
  });
}

// What a decision hands the phone: its notices, then its regions.
export type Phone = {
  notices: (notices: Notice[]) => Promise<void>;
  regions: (regions: Region[]) => Promise<void>;
};

// One event, decided from the phone's own store and kept there: the background task's and
// the foreground's alike. No network. With `phone`, the decision is carried out before it
// is kept, inside the kept state's one queue: so a decision the phone would not take is
// not recorded as done and the next one makes it again; and decisions, the app's and the
// task's alike, reach the phone whole and in the order they were made, never one's removal
// after another's show.
export async function step(
  store: Store,
  event: ArrivalEvent,
  deps: { now: number; enabled: Enabled },
  phone?: Phone,
): Promise<{ regions: Region[]; notices: Notice[] }> {
  const snap = await readSnapshot(store);
  const none = { regions: [] as Region[], notices: [] as Notice[] };
  if (snap === null) {
    // Nobody is signed in: nothing is watched.
    await phone?.regions([]);
    return none;
  }
  const me = snap.data.me.id;
  return (
    (await updateKept(store, me, async (kept) => {
      // Read again as its turn comes: signed out while it waited, it decides nothing, and
      // what the sign-out swept stays swept.
      const held = await readSnapshot(store);
      if (held?.data.me.id !== me) return [kept, none];
      const records = await store.records(me);
      const d = decide({
        event,
        data: held.data,
        clock: clockState(held.data, records),
        records,
        kept,
        enabled: deps.enabled,
        now: deps.now,
      });
      if (phone !== undefined) {
        await phone.notices(d.notices);
        await phone.regions(d.regions);
      }
      return [d.kept, { regions: d.regions, notices: d.notices }] as [
        ArrivalKept,
        { regions: Region[]; notices: Notice[] },
      ];
    })) ?? none
  );
}

// A decision carried out on the phone, whatever happened meanwhile to whoever asked for
// it (a screen rendered again, an app sent to the back). A failure of the phone's or the
// store's is let go: nothing was kept of it, and the next decision makes it again.
export async function carryOut(
  store: Store,
  event: ArrivalEvent,
  deps: { now: number; enabled: Enabled },
  phone: Phone,
): Promise<void> {
  try {
    await step(store, event, deps, phone);
  } catch {
    // Nothing more the phone will do now.
  }
}

export type TapOutcome =
  | { done: "saved"; act: "start" | "end" }
  | { done: "nothing"; reason: Reason }
  // Face ID or fingerprint not given: nothing recorded, the offer still unused.
  | { done: "unconfirmed"; cancelled: boolean }
  // The store would not write: said as Today says it.
  | { done: "failed" };

const CANCELLED = new Set(["user_cancel", "system_cancel", "app_cancel"]);

export type Confirm = (
  act: Act,
  jobName: string,
) => Promise<{ success: true } | { success: false; error: string }>;

// The confirmation: Face ID or fingerprint, never the phone's passcode (a passcode can be
// shared; it proves the phone, not the person), with no button for it, and on Android a
// strong (Class 3) biometric only (expo-local-authentication 58.0.3's typings, read
// 2026-12-14: disableDeviceFallback, fallbackLabel "" hides the iPhone's passcode button,
// biometricsSecurityLevel). A lockout, a cancel or a failure is no confirmation. Its Cancel
// is in the app's language: the system's own would follow the phone's.
export type ConfirmOptions = {
  promptMessage: string;
  cancelLabel: string;
  disableDeviceFallback: true;
  fallbackLabel: "";
  biometricsSecurityLevel: "strong";
};
export const confirmWith =
  (
    authenticate: (
      options: ConfirmOptions,
    ) => Promise<{ success: true } | { success: false; error: string }>,
    prompt: (act: Act, jobName: string) => string,
    cancelLabel: string,
  ): Confirm =>
  async (act, jobName) => {
    const answer = await authenticate({
      promptMessage: prompt(act, jobName),
      cancelLabel,
      disableDeviceFallback: true,
      fallbackLabel: "",
      biometricsSecurityLevel: "strong",
    });
    return answer.success ? { success: true } : { success: false, error: answer.error };
  };

// A tap on an offer, carried out: decided from the phone's own state, confirmed by Face ID
// or fingerprint naming the act and the job, decided again at the confirmation's moment, then
// written by the same capture() Today's button uses. The offer is used only once that
// write is saved.
export async function actOnTap(
  store: Store,
  offer: OfferRef,
  deps: {
    now: () => number;
    enabled: Enabled;
    confirm: Confirm;
    capture: (tap: Tap) => Promise<Captured>;
  },
): Promise<TapOutcome> {
  const judge = async () => {
    const kept = await readSnapshot(store);
    if (kept === null)
      return { act: { do: "nothing", reason: "off" } as TapAct, me: null };
    const me = kept.data.me.id;
    const records = await store.records(me);
    const act = decideTap({
      offer,
      data: kept.data,
      clock: clockState(kept.data, records),
      records,
      kept: await readKept(store, me),
      enabled: deps.enabled,
      now: deps.now(),
    });
    const job =
      kept.data.shifts.find((s) => s.job.id === offer.jobId)?.job.name ??
      kept.data.jobs.find((j) => j.id === offer.jobId)?.name ??
      "";
    return { act, me, job };
  };
  const first = await judge();
  if (first.act.do === "nothing") return { done: "nothing", reason: first.act.reason };
  const answer = await deps.confirm(offer.act, first.job ?? "");
  if (!answer.success) {
    return { done: "unconfirmed", cancelled: CANCELLED.has(answer.error) };
  }
  const now = await judge();
  if (now.act.do === "nothing" || now.me === null) {
    return { done: "nothing", reason: now.act.do === "nothing" ? now.act.reason : "off" };
  }
  const tap: Tap =
    now.act.do === "start"
      ? { action: "start", jobId: now.act.jobId }
      : { action: "end" };
  const written = await deps.capture(tap);
  if (written === "failed") return { done: "failed" };
  if (written === "none") return { done: "nothing", reason: "onClock" };
  // The entry is saved: a mark that will not write leaves the offer unused, and a second tap
  // then finds the clock already moved.
  await updateKept(store, now.me, (kept) => markUsed(kept, offer)).catch(() => undefined);
  return { done: "saved", act: now.act.do };
}

// What Today says after a tap on an offer: the saved mark, the store's refusal, or one line
// on why nothing was recorded. A cancelled confirmation, a tap on a break and an offer for
// someone else say nothing.
export type ArrivalNote =
  | { kind: "saved" }
  | { kind: "failed" }
  | {
      kind: "nothing";
      reason: Exclude<Reason, "paused" | "other"> | "unconfirmed" | "error";
    };

export async function noteAfter(tap: Promise<TapOutcome>): Promise<ArrivalNote | null> {
  let done: TapOutcome;
  try {
    done = await tap;
  } catch {
    // Thrown before anything was written: capture() answers "failed" rather than throw,
    // and the mark after a saved entry is waited on but its failure is let go (actOnTap).
    return { kind: "nothing", reason: "error" };
  }
  if (done.done === "saved") return { kind: "saved" };
  if (done.done === "failed") return { kind: "failed" };
  if (done.done === "unconfirmed") {
    return done.cancelled ? null : { kind: "nothing", reason: "unconfirmed" };
  }
  return done.reason === "paused" || done.reason === "other"
    ? null
    : { kind: "nothing", reason: done.reason };
}

// What signing out takes off the phone: every arrival offer and every shift reminder.
export const atSignOut = (ids: readonly string[]): string[] =>
  ids.filter((id) => id.startsWith("arrival-") || id.startsWith("shift-"));

// A sweep begun and not known to have ended, and whose it is ("" when nobody could tell).
export const OWED_KEY = "arrival-sweep-owed";

// The sign-out's sweep, with the person's kept offers. The snapshot goes first and the sweep
// takes its turn after: a decision or a reminder still being carried out ends before it, and
// one that comes later finds nobody signed in (inTurn and step). The snapshot goes at once
// and the sweep can be slow, so that it is owed is written before, and erased only once it
// is over: an app closed in between finishes it as it next starts (session.tsx).
export async function sweepAtSignOut(
  store: Store,
  sweep: () => Promise<void>,
): Promise<void> {
  const me =
    (await readSnapshot(store))?.data.me.id ?? (await store.read(OWED_KEY)) ?? "";
  await store.write(OWED_KEY, me);
  await store.write(SNAPSHOT_KEY, null);
  if (me === "") await inTurn(store, sweep);
  else {
    await updateKept(store, me, async () => {
      await sweep();
      return EMPTY_KEPT;
    });
  }
  await store.write(OWED_KEY, null);
}

// Whether a start with nobody signed in has a sweep to finish: one begun, or a snapshot
// still here, which means the app closed before it began.
export const sweepOwed = async (store: Store): Promise<boolean> =>
  (await store.read(OWED_KEY)) !== null || (await store.read(SNAPSHOT_KEY)) !== null;

// Signing out: the session ends in the app first, so no cycle and no screen of it is left to
// undo what follows. The kept session goes next, before the sweep, which can be slow: an app
// closed meanwhile opens signed out. A step that fails is reported, and the rest still run.
export async function signOutWith(steps: {
  end: () => void;
  forget: () => Promise<void>;
  stop: () => Promise<void>;
  clear: () => Promise<void>;
  report: (error: unknown) => void;
}): Promise<void> {
  steps.end();
  for (const step of [steps.forget, steps.stop, steps.clear]) {
    try {
      await step();
    } catch (error) {
      steps.report(error);
    }
  }
}

// The session as held from this start: refused from the moment a call is refused until one
// is taken, and, when it was last written refused, until the server takes a call. A cycle
// that never reached it (offline, unreachable) says nothing either way.
export const heldSession = (input: {
  refused: boolean;
  taken: boolean;
  kept: string | null;
}): boolean => input.refused || (!input.taken && input.kept === "session");

// A tap that launched the app may come both through the listener and as the last response:
// each response, by its notification's identifier and time, is handled once.
export function onceEach(): (key: string) => boolean {
  const seen = new Set<string>();
  return (key) => {
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  };
}

// Android 11 and later answer the request for "all the time" by opening the system's settings
// page, and the answer may come before the person has chosen: what is allowed is read again
// when the app comes back from it, and only then is it settled. An answer that came without
// the app ever leaving (the system ignores a request it has already refused) is settled at
// once.
export function settingsStep(input: {
  allowed: boolean;
  opensSettings: boolean;
  left: boolean;
  back: boolean;
}): "on" | "wait" | "off" {
  if (input.allowed) return "on";
  return input.opensSettings && input.left && !input.back ? "wait" : "off";
}

// Android confirms only with a strong (Class 3) biometric (ConfirmOptions): a phone whose
// best enrolled is weak (expo-local-authentication's SecurityLevel.BIOMETRIC_WEAK, 2) cannot
// confirm. An iPhone has no weak one.
export const strongEnough = (platform: string, level: number): boolean =>
  platform !== "android" || level !== 2;

// Me's line, a worker's only. The office turns the feature on and off: "off" until the pull
// says it is on for this person; then "setUp" until this phone allows what it needs, with
// the reason where the page cannot help yet (`why`); then "on".
export function arrivalStatus(input: {
  role: Role;
  // The last pull's `arrivalOffer`.
  offered: boolean;
  keyOn: boolean;
  build: boolean;
  // The phone can confirm (strongEnough).
  strong: boolean;
  background: boolean;
  notifications: boolean;
}): {
  shown: boolean;
  state: "off" | "setUp" | "on";
  why: "key" | "build" | "weak" | null;
} {
  const shown = input.role === "worker";
  if (!input.offered) return { shown, state: "off", why: null };
  const why = !input.keyOn
    ? "key"
    : !input.build
      ? "build"
      : !input.strong
        ? "weak"
        : null;
  const allowed = input.background && input.notifications;
  return { shown, state: why === null && allowed ? "on" : "setUp", why };
}

// The page opens by itself once: when the office has turned the feature on, nothing but the
// phone's own permissions stands in its way, and this phone has never shown it to the person.
export const opensPage = (
  status: ReturnType<typeof arrivalStatus>,
  asked: boolean,
): boolean => status.shown && status.state === "setUp" && status.why === null && !asked;

// What the page says the phone will ask for: only what was not allowed as the page opened,
// in the order it is asked; each then reads allowed once it is, and the first that is not
// is the next.
export const ASKS = ["notifications", "whileUsing", "always"] as const;
export type Ask = (typeof ASKS)[number];
export type Allowed = Record<Ask, boolean>;
export function pageAsks(
  atOpen: Allowed,
  now: Allowed,
): { ask: Ask; state: "allowed" | "next" | "later" }[] {
  const asked = ASKS.filter((ask) => !atOpen[ask]);
  const next = asked.find((ask) => !now[ask]);
  return asked.map((ask) => ({
    ask,
    state: now[ask] ? "allowed" : ask === next ? "next" : "later",
  }));
}
