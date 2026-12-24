// An address change against real commits: two admins changing one person at once, one of
// them signing the person out everywhere instead, and the person's own phone sending a clock
// tap while their address is being changed. None can be shown inside one rolled-back
// transaction. A database of its own (helpers.ts, disposableDb), dropped at the end with
// everything committed in it. The provider is a stand-in that waits until the test lets it
// answer, which is where the real one spends its time: inside the change's transaction,
// with the person's row locked. And two admins emailing one person's invitation at once,
// the mail service standing in the same way.
import { addressChanges, entries, invitationSends, users } from "@trader/db/schema";
import { asc, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createContext } from "../../src/core/context";
import {
  localDirectory,
  type IdentityDirectory,
  type VerifiedIdentity,
} from "../../src/core/identity";
import type { Mailer } from "../../src/core/mailer";
import { createCallerFactory } from "../../src/core/trpc";
import { INVITATION_EMAILS_A_DAY } from "../../src/people/invitation";
import { appRouter } from "../../src/router";
import {
  boundIn,
  disposableDb,
  quietReporter,
  REQUEST_ID,
  uuidv7,
  waitForLockWait,
  workDayIn,
} from "../helpers";

let D: Awaited<ReturnType<typeof disposableDb>>;
let app: ReturnType<typeof D.app>;

beforeAll(async () => {
  D = await disposableDb();
  app = D.app();
}, 60_000);
afterAll(async () => {
  await D.drop();
}, 60_000);

const caller = (
  who: VerifiedIdentity,
  directory: IdentityDirectory = localDirectory,
  mailer?: Mailer,
) =>
  createCallerFactory(appRouter)(
    createContext({
      directory,
      ...(mailer !== undefined && { mailer, getAppUrl: "https://app.test/get" }),
      db: app,
      identity: who,
      reporter: quietReporter,
      requestId: REQUEST_ID,
    }),
  );

// A provider that says when it has been asked, and answers only when let.
function gated() {
  let open: () => void = () => {};
  const opened = new Promise<void>((resolve) => (open = resolve));
  let asked: () => void = () => {};
  const wasAsked = new Promise<void>((resolve) => (asked = resolve));
  const directory: IdentityDirectory = {
    ...localDirectory,
    readdress: async () => {
      asked();
      await opened;
      return "done";
    },
  };
  return { directory, wasAsked, open };
}

// A committed working day with two admins and a bound worker who signs in with a number.
async function world() {
  return D.owner.transaction(async (tx) => {
    const d = await workDayIn(tx);
    const first = await boundIn(tx, d.companyId, "admin");
    const second = await boundIn(tx, d.companyId, "admin");
    const w = await boundIn(tx, d.companyId, "worker");
    await tx.update(users).set({ signInPhone: "+14015550170" }).where(eq(users.id, w.id));
    return { ...d, first, second, w };
  });
}

const changesOf = (userId: string) =>
  D.owner
    .select({ from: addressChanges.oldValue, to: addressChanges.newValue })
    .from(addressChanges)
    .where(eq(addressChanges.userId, userId))
    .orderBy(asc(addressChanges.createdAt), asc(addressChanges.id));

describe("an address change, on real commits", () => {
  it("takes two admins' changes of one person one after the other, each recorded from what it found", async () => {
    const d = await world();
    const g = gated();
    const one = caller(
      d.first.who as VerifiedIdentity,
      g.directory,
    ).people.setSignInPhone({
      userId: d.w.id,
      phone: "+14015550171",
    });
    await g.wasAsked;
    // The first holds the person's row until the provider answers. The second waits on it.
    const two = caller(d.second.who as VerifiedIdentity).people.setSignInPhone({
      userId: d.w.id,
      phone: "+14015550172",
    });
    await waitForLockWait(D.owner, '%from "users"%for update%');
    g.open();
    expect(await one).toMatchObject({ result: "changed" });
    expect(await two).toMatchObject({
      result: "changed",
      user: { signInPhone: "+14015550172" },
    });
    // The second change is from the first's number, not from the one both saw on screen.
    expect(await changesOf(d.w.id)).toEqual([
      { from: "+14015550170", to: "+14015550171" },
      { from: "+14015550171", to: "+14015550172" },
    ]);
  }, 20_000);

  // The address the lost phone's owner gave a minute ago is the one that must stay: a
  // sign-out that handed over the one it replaced would put it back on the login.
  it("signs a person out everywhere with the address a change before it left them", async () => {
    const d = await world();
    const g = gated();
    const change = caller(
      d.first.who as VerifiedIdentity,
      g.directory,
    ).people.setSignInPhone({ userId: d.w.id, phone: "+14015550173" });
    await g.wasAsked;
    const handed: unknown[] = [];
    const out = caller(d.second.who as VerifiedIdentity, {
      ...localDirectory,
      readdress: (person) => {
        handed.push([person.phone, person.fresh]);
        return Promise.resolve("done");
      },
    }).people.signOutEverywhere({ userId: d.w.id });
    await waitForLockWait(D.owner, '%from "users"%for update%');
    expect(handed).toEqual([]);
    g.open();
    expect(await change).toMatchObject({ result: "changed" });
    expect(await out).toEqual({ result: "signed_out" });
    expect(handed).toEqual([["+14015550173", true]]);
  }, 20_000);

  it("holds a clock tap from the person's own phone until the change is done, and loses none", async () => {
    const d = await world();
    const g = gated();
    const change = caller(d.first.who as VerifiedIdentity, g.directory).people.setEmail({
      userId: d.w.id,
      email: `moved-${uuidv7()}@crew.test`,
    });
    await g.wasAsked;
    const tap = {
      id: uuidv7(),
      kind: "labor_event" as const,
      schemaVersion: 1,
      payload: {
        workerId: d.w.id,
        jobId: d.J,
        type: "started",
        clientTimestamp: new Date("2026-10-05T12:00:00Z"),
        location: { lat: 41.824, lng: -71.4128, accuracyM: 8 },
        timeSetByUser: false,
        capturedOffline: false,
      },
    };
    const pushed = caller(d.w.who as VerifiedIdentity).sync.push({
      protocolVersion: 1,
      deviceNow: new Date(),
      records: [tap],
    });
    // The tap reads its sender's row under a lock, and the change holds that row.
    await waitForLockWait(D.owner, '%from "users"%for share%');
    g.open();
    expect(await change).toMatchObject({ result: "changed" });
    await pushed;
    const events = await D.owner
      .select({ id: entries.id })
      .from(entries)
      .where(eq(entries.id, tap.id));
    expect(events).toEqual([{ id: tap.id }]);
  }, 20_000);
});

describe("an invitation emailed by two admins at once", () => {
  it("counts the send still being made, so the day's limit holds", async () => {
    const d = await world();
    const [invited] = await D.owner
      .insert(users)
      .values({
        companyId: d.companyId,
        name: "Elio",
        email: `elio-${uuidv7()}@crew.test`,
      })
      .returning({ id: users.id });
    const userId = invited!.id;
    // One short of the day's limit.
    await D.owner.insert(invitationSends).values(
      Array.from({ length: INVITATION_EMAILS_A_DAY - 1 }, () => ({
        id: uuidv7(),
        companyId: d.companyId,
        sentByUserId: d.first.id,
        userId,
        channel: "email" as const,
        recipient: "elio@crew.test",
        outcome: "sent" as const,
        providerMessageId: "msg_0",
      })),
    );
    let mails = 0;
    let open: () => void = () => {};
    const opened = new Promise<void>((resolve) => (open = resolve));
    let asked: () => void = () => {};
    const wasAsked = new Promise<void>((resolve) => (asked = resolve));
    const mailer: Mailer = {
      send: async () => {
        mails += 1;
        asked();
        await opened;
        return { ok: true, messageId: "msg_1" };
      },
    };
    const send = (who: unknown) =>
      caller(who as VerifiedIdentity, localDirectory, mailer).people.sendInvitation({
        id: uuidv7(),
        userId,
      });
    const one = send(d.first.who);
    await wasAsked;
    const two = send(d.second.who);
    await waitForLockWait(D.owner, "%pg_advisory_xact_lock%");
    open();
    expect(await one).toEqual({ result: "sent" });
    expect(await two).toEqual({ result: "rejected", code: "too_many" });
    expect(mails).toBe(1);
  }, 20_000);
});
