// Every kept build's calls (kept-builds.ts), each made to work: sent as its phone sends it,
// on the day it was recorded, to a database that holds the people, the jobs, the shift and
// the invoice it names. Someone it is not for is refused in the way the phone knows, and
// changes nothing; then it is accepted, and changes the rows it is for and no other; and a
// write sent again, as by a phone that got no answer, is told so and changes nothing.
// replay.test.ts asks less, of an empty company: that every call is understood.
//
// To read a failure: it names the build, the call by its place in calls.json, and the step.
// A build's calls run in that order, each on what the ones before it left, so of several
// failures the first is the one to read. A call this server refuses as malformed, or fails
// at, throws the server's own error. A call that SCENARIOS does not name fails until it says
// what the call is answered.
import { readFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";

import type { Db } from "@trader/db";
import {
  addressChanges,
  companies,
  customers,
  entries,
  invoiceCounters,
  invoiceLineItems,
  invoicePayments,
  invoices,
  invoiceSends,
  jobs,
  shifts,
  users,
} from "@trader/db/schema";
import type { inferRouterInputs } from "@trpc/server";
import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import { and, eq, inArray, isNull } from "drizzle-orm";
import superjson, { type SuperJSONResult } from "superjson";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { createContext, type DemoDoor } from "../../src/core/context";
import { localDirectory, type VerifiedIdentity } from "../../src/core/identity";
import { appRouter, type AppRouter } from "../../src/router";
import {
  appCaller,
  disposableDb,
  eventIn,
  identity,
  phoneIdentity,
  quietReporter,
  REQUEST_ID,
  type WorkDay,
} from "../helpers";
import { builds, type Recorded } from "./kept-builds";

// What the calls name, and when they were made: the phone's recorder (apps/mobile
// test/calls.test.ts) holds the same.
const id = (end: string) => `01900000-0000-7000-8000-${end.padStart(12, "0")}`;
const WORKER = id("1");
const OTHER = id("2");
const JOB = id("a");
const OTHER_JOB = id("b");
const SHIFT = id("b1");
const INVOICE = id("c1");
const TAP = "01a20ddb-3700-7000-8909-090909090909";
const TODAY = "2026-11-24";
const TAPPED = new Date("2026-11-24T14:00:00Z");
const NOW = new Date("2026-11-24T14:00:01Z");
const EMAIL = "luis@example.com";
const EMAIL_CODE = "123456";
const DEMO = { phone: "+14015550100", code: "a-long-demo-code" };
// And who is not in them.
const ADMIN = id("3");
const GONE = id("4");
const MOVED = id("5");
const CUSTOMER = id("d1");
const TOTAL_CENTS = 200_000;

const who = {
  admin: identity("sub-admin", "admin@co.test"),
  // Invited by number alone, so with no email yet.
  worker: phoneIdentity("sub-worker", DEMO.phone),
  other: identity("sub-other", "other@co.test"),
  // Deactivated; and one whose sign-in address the office changed since the key was made.
  gone: identity("sub-gone", "gone@co.test"),
  moved: identity("sub-moved", "moved@co.test"),
  nobody: null,
} satisfies Record<string, VerifiedIdentity | null>;

let D: Awaited<ReturnType<typeof disposableDb>>;
let app: Db;
let companyId: string;
let door: DemoDoor;
let mails: string[];

async function world() {
  const owner = D.owner;
  const [company] = await owner
    .insert(companies)
    .values({ name: "Recorded Co", timezone: "America/New_York", demo: true })
    .returning({ id: companies.id });
  companyId = company!.id;
  await owner.insert(invoiceCounters).values({ companyId, nextInvoiceNumber: 1001 });
  const person = (sub: string, p: { id: string; name: string }) => ({
    companyId,
    identitySubject: `sub-${sub}`,
    email: `${sub}@co.test`,
    ...p,
  });
  await owner.insert(users).values([
    { ...person("admin", { id: ADMIN, name: "Office" }), role: "admin" as const },
    person("other", { id: OTHER, name: "Ana Ruiz" }),
    person("moved", { id: MOVED, name: "Moved" }),
    { ...person("gone", { id: GONE, name: "Gone" }), deactivatedAt: new Date() },
    {
      ...person("worker", { id: WORKER, name: "Luis" }),
      email: null,
      signInPhone: DEMO.phone,
    },
  ]);
  await owner.insert(addressChanges).values({
    companyId,
    userId: MOVED,
    field: "email",
    oldValue: "before@co.test",
    newValue: "moved@co.test",
    changedByUserId: ADMIN,
  });
  await owner.insert(customers).values({ id: CUSTOMER, companyId, name: "Casey Lee" });
  await owner.insert(jobs).values([
    { id: JOB, companyId, customerId: CUSTOMER, name: "Elm St" },
    { id: OTHER_JOB, companyId, customerId: CUSTOMER, name: "Oak Ave" },
  ]);
  await owner.insert(invoices).values({
    id: INVOICE,
    companyId,
    customerId: CUSTOMER,
    jobId: JOB,
    currency: "USD",
    taxCents: 0,
  });
  await owner.insert(invoiceLineItems).values({
    companyId,
    invoiceId: INVOICE,
    currency: "USD",
    position: 0,
    description: "Exterior painting",
    quantity: "1",
    unitPriceCents: TOTAL_CENTS,
    amountCents: TOTAL_CENTS,
  });
  expect(
    await appCaller(app, who.admin).invoice.issue({ invoiceId: INVOICE }),
  ).toMatchObject({ result: "issued" });
}

// Nothing planned for the person on those days but what has started: how the form and the
// Crew tab find someone they offer to plan.
const free = (userId: string, days: string[]) =>
  D.owner
    .delete(shifts)
    .where(
      and(
        eq(shifts.userId, userId),
        inArray(shifts.workDate, days),
        isNull(shifts.lockedAt),
      ),
    );

// The shift stands as Schedule showed it: as the calls before left it or, when they left
// none, Ana's day on Elm St, from seven or from the end of the shift she has started.
async function planned(shiftId: string) {
  if ((await D.owner.$count(shifts, eq(shifts.id, shiftId))) > 0) return;
  await free(OTHER, [TODAY]);
  const [started] = await D.owner
    .select({ end: shifts.expectedEnd })
    .from(shifts)
    .where(and(eq(shifts.userId, OTHER), eq(shifts.workDate, TODAY)));
  await D.owner.insert(shifts).values({
    id: shiftId,
    companyId,
    userId: OTHER,
    jobId: JOB,
    workDate: TODAY,
    expectedStart: started?.end ?? "07:00",
    expectedEnd: "15:30",
  });
}

// Ana clocked in on it at seven: an early end is offered only for a shift under way.
async function underWay(shiftId: string) {
  await planned(shiftId);
  await D.owner.transaction(async (tx) => {
    const lockedByEventId = await eventIn(tx, { companyId } as WorkDay, {
      worker: OTHER,
      job: JOB,
      type: "started",
      client: "2026-11-24T12:00:00Z",
    });
    await tx
      .update(shifts)
      .set({ lockedAt: new Date(), lockedByEventId })
      .where(eq(shifts.id, shiftId));
  });
}

type Scenario = {
  // What the phone had before it when it made the call, where the calls before do not leave it.
  before?: () => Promise<unknown>;
  by: VerifiedIdentity | null;
  // Someone it is not for, and what they are told. `elsewhere`: the same phone, asking a
  // server with no Demo door.
  refused?: { to: VerifiedIdentity | "elsewhere"; told: object };
  answer: object;
  // A write: the rows it changes (null: gone), and what the same call is answered again.
  changes?: Record<string, object | null>;
  again?: object;
};

const FORBIDDEN = { refused: "FORBIDDEN" };
const UNAUTHORIZED = { refused: "UNAUTHORIZED" };
// A call of the admin's phone: a worker is refused at the gate.
const office = (s: Omit<Scenario, "by" | "refused">): Scenario => ({
  by: who.admin,
  refused: { to: who.worker, told: FORBIDDEN },
  ...s,
});
const has = (row: object) => expect.arrayContaining([expect.objectContaining(row)]);
// A shift's row, its times as Postgres writes them.
const plan = (
  userId: string,
  jobId: string,
  workDate: string,
  start: string,
  end: string,
) => ({
  userId,
  jobId,
  workDate,
  expectedStart: `${start}:00`,
  expectedEnd: `${end}:00`,
});

type In = inferRouterInputs<AppRouter>;

const SCENARIOS = {
  "me.get": (i: In["me"]["get"]): Scenario => ({
    by: who.worker,
    refused: { to: i == null ? who.gone : who.moved, told: UNAUTHORIZED },
    answer: { id: WORKER, role: "worker", signInPhone: DEMO.phone },
  }),
  "me.update": (i: In["me"]["update"]) =>
    office({
      answer: { id: ADMIN, name: i.name, phone: i.phone },
      changes: { [`users ${ADMIN}`]: { name: i.name, phone: i.phone } },
      again: { id: ADMIN, name: i.name, phone: i.phone },
    }),
  "me.sendEmailCode": (i: In["me"]["sendEmailCode"]): Scenario => ({
    by: who.worker,
    refused: { to: who.other, told: { result: "rejected", code: "has_email" } },
    answer: { result: "sent" },
    changes: { [`users ${WORKER}`]: { emailClaim: i.email, email: null } },
    again: { result: "rejected", code: "too_soon" },
  }),
  "me.addEmail": (_: In["me"]["addEmail"]): Scenario => ({
    by: who.worker,
    refused: { to: who.other, told: { result: "rejected", code: "has_email" } },
    answer: { result: "added", email: EMAIL },
    changes: {
      [`users ${WORKER}`]: { email: EMAIL },
      [`addressChanges ${WORKER}`]: {
        field: "email",
        oldValue: null,
        newValue: EMAIL,
        changedByUserId: WORKER,
      },
    },
    again: { result: "rejected", code: "has_email" },
  }),
  // Public: a phone asks before anyone has signed in.
  "status.get": (_: In["status"]["get"]): Scenario => ({
    by: who.nobody,
    answer: { version: 1, state: "normal" },
  }),
  "sync.push": (i: In["sync"]["push"]): Scenario => {
    const answered = (r: object) => ({
      results: i.records.map((record) => ({ id: (record as { id: string }).id, ...r })),
    });
    return {
      by: who.worker,
      refused: {
        to: who.other,
        told: answered({ result: "rejected", code: "not_permitted" }),
      },
      answer: answered({ result: "accepted" }),
      changes: {
        [`entries ${TAP}`]: {
          workerId: WORKER,
          jobId: JOB,
          type: "started",
          clientTimestamp: TAPPED,
        },
      },
      again: answered({ result: "duplicate" }),
    };
  },
  "sync.pull": (_: In["sync"]["pull"]): Scenario => ({
    by: who.worker,
    refused: { to: who.gone, told: UNAUTHORIZED },
    answer: {
      me: { id: WORKER, role: "worker" },
      jobs: has({ id: JOB, name: "Elm St", status: "open" }),
      sessions: [
        {
          rootEventId: TAP,
          jobId: JOB,
          workDate: TODAY,
          startedAt: TAPPED,
          endedAt: null,
        },
      ],
      events: [{ id: TAP, type: "started", jobId: JOB, clientTimestamp: TAPPED }],
    },
  }),
  "overview.today": (_: In["overview"]["today"]) =>
    office({
      answer: {
        today: TODAY,
        people: has({
          person: expect.objectContaining({ id: WORKER }),
          clock: { status: "working", jobId: JOB, since: TAPPED, sinceDay: TODAY },
        }),
        jobs: has({ id: JOB, name: "Elm St" }),
      },
    }),
  "people.list": (_: In["people"]["list"]) =>
    office({ answer: has({ id: OTHER, name: "Ana Ruiz", role: "worker" }) }),
  "job.setLocation": (i: In["job"]["setLocation"]) =>
    office({
      answer: { result: "updated", job: { id: i.jobId, location: i.location } },
      changes: {
        [`jobs ${i.jobId}`]: {
          locationLat: i.location.lat,
          locationLng: i.location.lng,
          locationRadiusM: i.location.radiusM,
          locationSource: "phone",
        },
      },
      again: { result: "updated", job: { id: i.jobId, location: i.location } },
    }),
  "shift.week": (i: In["shift"]["week"]) =>
    office({
      before: () => planned(SHIFT),
      answer: {
        weekStart: i.weekStart,
        shifts: has({
          id: SHIFT,
          workDate: TODAY,
          expectedStart: "07:00",
          expectedEnd: "15:30",
          worker: expect.objectContaining({ id: OTHER, name: "Ana Ruiz" }),
          job: expect.objectContaining({ id: JOB, name: "Elm St" }),
          mayClockIn: true,
          locked: false,
        }),
      },
    }),
  "shift.moveToday": (i: In["shift"]["moveToday"]) => {
    const shift = {
      id: i.id,
      workDate: TODAY,
      expectedStart: i.at,
      expectedEnd: i.expectedEnd,
    };
    return office({
      // No shift covers the minute, so the call names the end.
      before: () => free(i.userId, [TODAY]),
      answer: { result: "moved", shift, ended: null },
      changes: {
        [`shifts ${i.id}`]: plan(i.userId, i.jobId, TODAY, i.at, i.expectedEnd!),
      },
      again: { result: "duplicate", shift },
    });
  },
  "shift.create": (i: In["shift"]["create"]) => {
    const answered = (result: string) => ({
      result: "planned",
      days: i.days.map((day) => ({ ...day, result })),
    });
    return office({
      before: () =>
        free(
          i.userId,
          i.days.map((d) => d.workDate),
        ),
      answer: answered("created"),
      changes: Object.fromEntries(
        i.days.map((day) => [
          `shifts ${day.id}`,
          plan(i.userId, i.jobId, day.workDate, i.expectedStart, i.expectedEnd),
        ]),
      ),
      again: answered("duplicate"),
    });
  },
  "shift.update": (i: In["shift"]["update"]) =>
    office({
      before: () => planned(i.shiftId),
      answer: { result: "updated" },
      changes: {
        // Whom and where are named only when they change: left out, they stay as recorded.
        [`shifts ${i.shiftId}`]: plan(
          i.userId ?? OTHER,
          i.jobId ?? JOB,
          i.workDate,
          i.expectedStart,
          i.expectedEnd,
        ),
      },
      again: { result: "unchanged" },
    }),
  "shift.remove": (i: In["shift"]["remove"]) =>
    office({
      before: () => planned(i.shiftId),
      answer: { result: "removed" },
      changes: { [`shifts ${i.shiftId}`]: null },
      again: { result: "unchanged" },
    }),
  "shift.endEarly": (i: In["shift"]["endEarly"]) =>
    office({
      before: () => underWay(i.shiftId),
      answer: { result: "updated" },
      changes: {
        [`shifts ${i.shiftId}`]: plan(OTHER, JOB, TODAY, "07:00", i.expectedEnd),
      },
      again: { result: "unchanged" },
    }),
  "invoice.list": (_: In["invoice"]["list"]) =>
    office({
      answer: {
        items: [
          {
            id: INVOICE,
            number: 1001,
            status: "issued",
            totalCents: TOTAL_CENTS,
            owedCents: TOTAL_CENTS,
          },
        ],
        truncated: false,
      },
    }),
  "invoice.totals": (_: In["invoice"]["totals"]) =>
    office({
      answer: { today: TODAY, outstanding: [{ currency: "USD", cents: TOTAL_CENTS }] },
    }),
  "invoice.read": (i: In["invoice"]["read"]) =>
    office({
      answer: {
        id: i.invoiceId,
        number: 1001,
        status: "issued",
        owedCents: TOTAL_CENTS,
        customer: { name: "Casey Lee" },
        job: { name: "Elm St" },
        lines: [{ description: "Exterior painting", amountCents: TOTAL_CENTS }],
        payments: [],
      },
    }),
  "invoice.recordPayment": (i: In["invoice"]["recordPayment"]) =>
    office({
      answer: { result: "recorded" },
      changes: {
        [`invoicePayments ${i.id}`]: {
          invoiceId: i.invoiceId,
          amountCents: i.amountCents,
          paidOn: i.paidOn,
          method: i.method,
          note: i.note,
          recordedByUserId: ADMIN,
        },
      },
      again: { result: "duplicate" },
    }),
  "invoice.send": (i: In["invoice"]["send"]) =>
    office({
      answer: { result: "sent" },
      // One email, whatever the sends.
      changes: {
        [`invoiceSends ${i.id}`]: { recipient: i.to, outcome: "sent" },
        "mail 1": { to: i.to },
      },
      again: { result: "duplicate", outcome: "sent" },
    }),
  "invoice.pdf": (_: In["invoice"]["pdf"]) =>
    office({
      // "%PDF-", in base 64.
      answer: { result: "rendered", pdf: expect.stringMatching(/^JVBERi/) },
    }),
  "demo.signIn": (_: In["demo"]["signIn"]): Scenario => ({
    by: who.nobody,
    refused: { to: "elsewhere", told: { result: "refused" } },
    answer: { result: "ticket", ticket: "ticket for sub-worker" },
    changes: {},
    again: { result: "ticket", ticket: "ticket for sub-worker" },
  }),
};

function scenarioOf(call: Recorded): Scenario {
  const scenario = SCENARIOS[call.path as keyof typeof SCENARIOS] as
    ((input: unknown) => Scenario) | undefined;
  if (scenario === undefined) {
    throw new Error(`SCENARIOS does not say what ${call.path} is answered: add it`);
  }
  return scenario(superjson.deserialize(call.input));
}

// As the phone's client puts it on the wire (its src/api.ts, one call to a batch), the
// recorded input as it stands, and as it reads the answer back. A refusal the phone knows is
// its code; anything else the server throws is thrown here.
async function send(call: Recorded, by: VerifiedIdentity | null | "elsewhere") {
  let thrown: unknown;
  const url = new URL(`http://test/api/trpc/${call.path}?batch=1`);
  const batch = JSON.stringify({ 0: call.input });
  if (call.type === "query") url.searchParams.set("input", batch);
  const response = await fetchRequestHandler({
    endpoint: "/api/trpc",
    router: appRouter,
    req: new Request(
      url,
      call.type === "query"
        ? {}
        : {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: batch,
          },
    ),
    createContext: () =>
      createContext({
        db: app,
        identity: by === "elsewhere" ? null : by,
        directory: localDirectory,
        mailer: {
          send: (mail) => {
            mails.push(mail.to);
            return Promise.resolve({ ok: true, messageId: null });
          },
        },
        emailCode: EMAIL_CODE,
        demo: by === "elsewhere" ? null : door,
        reporter: quietReporter,
        requestId: REQUEST_ID,
      }),
    onError: ({ error }) => {
      thrown = error;
    },
  });
  const [answer] = (await response.json()) as [
    { result?: { data: SuperJSONResult }; error?: { json: { data: { code: string } } } },
  ];
  if (answer.result !== undefined) return superjson.deserialize(answer.result.data);
  const code = answer.error?.json.data.code;
  if (code === "UNAUTHORIZED" || code === "FORBIDDEN") return { refused: code };
  throw thrown;
}

// Everything a phone's call can write, as stored, and the mail that went.
const TABLES = {
  users,
  jobs,
  shifts,
  entries,
  invoices,
  invoicePayments,
  invoiceSends,
  addressChanges,
};
async function stored() {
  const rows = new Map<string, object>(mails.map((to, i) => [`mail ${i + 1}`, { to }]));
  for (const [name, table] of Object.entries(TABLES)) {
    for (const row of await D.owner.select().from(table as typeof addressChanges)) {
      // A changed address takes an id of the server's making: it is known by whose it is.
      rows.set(`${name} ${table === addressChanges ? row.userId : row.id}`, row);
    }
  }
  return rows;
}
type Stored = Awaited<ReturnType<typeof stored>>;

// The rows that are not as they were: as they are now, or null for one that is gone.
const changed = (before: Stored, after: Stored) =>
  Object.fromEntries(
    [...new Set([...before.keys(), ...after.keys()])]
      .filter((key) => !isDeepStrictEqual(before.get(key), after.get(key)))
      .map((key) => [key, after.get(key) ?? null]),
  );

const every = builds(readFileSync).map((b) => [b.dir, b.calls] as const);
describe.each(every)("the calls build %s sends", (_dir, calls) => {
  beforeAll(async () => {
    // No minimum build and no pause (status.get), whatever the machine is set to.
    for (const name of [
      "TRADER_SYNC_MODE",
      "TRADER_MIN_BUILD_IOS",
      "TRADER_MIN_BUILD_ANDROID",
    ]) {
      vi.stubEnv(name, "");
    }
    D = await disposableDb();
    app = D.app();
    mails = [];
    // The server's today and now are the recording's. The database keeps its own clock,
    // which stamps receipts.
    vi.useFakeTimers({ toFake: ["Date"], now: NOW });
    await world();
    door = {
      code: DEMO.code,
      companyId,
      ticket: ({ subject }) => Promise.resolve(`ticket for ${subject}`),
    };
  }, 60_000);
  afterAll(async () => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    await D.drop();
  }, 60_000);

  it.each(calls.map((call, i) => [i + 1, call.path, call] as const))(
    "%i. %s works",
    async (_n, _path, call) => {
      const s = scenarioOf(call);
      // The whole answer goes with the step: a comparison leaves out a refusal's code.
      const told = (step: string, answer: unknown) =>
        expect(answer, `${step}: ${JSON.stringify(answer).slice(0, 300)}`);
      await s.before?.();
      const before = await stored();
      if (s.refused !== undefined) {
        told("someone it is not for", await send(call, s.refused.to)).toMatchObject(
          s.refused.told,
        );
        expect(changed(before, await stored()), "what the refused one changed").toEqual(
          {},
        );
      }
      told("as the phone sent it", await send(call, s.by)).toMatchObject(s.answer);
      const after = await stored();
      const rows = changed(before, after);
      const expected = s.changes ?? {};
      expect(Object.keys(rows).sort(), "the rows it changed").toEqual(
        Object.keys(expected).sort(),
      );
      expect(rows, "what it made of them").toMatchObject(expected);
      if (call.type === "query") return;
      told("sent again", await send(call, s.by)).toMatchObject(s.again!);
      expect(changed(after, await stored()), "what sending it again changed").toEqual({});
    },
  );
});
