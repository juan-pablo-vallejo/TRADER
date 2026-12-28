// What the harness's own companies hold beside the demo's (look-prepare.ts): the rows the demo
// has none of, so that no entry has to write them and no picture of the demo changes. Written
// as the demo writes its own (packages/api, demo/run.ts): through the API's procedures, by the
// person who would have made each, so a row here is one an office could have. An answer that is
// not the one planned stops the run.
//
// - Busy: a morning under way. Rosa works, Dev is on a break, Grace is on the clock since
//   yesterday, Paul is done, Nina and Hugo are late, Iris comes at four, Walt clocked in
//   as a worker and is an admin since; jobs and invoices at every step.
// - Crowded: more to attend to than Today shows; every job open and the one invoice a draft.
// - Quiet: begun, and nothing to attend to.
import { randomUUID } from "node:crypto";

import {
  appRouter,
  createCallerFactory,
  createContext,
  localDirectory,
  logReporter,
  type Mailer,
} from "@trader/api";
import { addDays, dayIn, instantNear, mondayOf } from "@trader/api/contract";
import type { Db, SeedCompany } from "@trader/db";

import { uuidv7 } from "../src/app/uuidv7";
import { COMPANY, CUSTOMER, INVOICE, JOB, PERSON, SHIFT } from "./look-ids";
import { EMAILS } from "./screens";

type Person = keyof typeof PERSON;
type Job = keyof typeof JOB;
type Invoice = keyof typeof INVOICE;
type Hours = readonly [start: string, end: string];

// Where it is about ten in the morning as the rows are written, whatever the hour of the run:
// the morning's clock-ins are behind it, the later shifts ahead, and the day does not end
// under a long run. Their pages are opened in the same zone (reach.ts).
const ahead = ((10 - new Date().getUTCHours() + 36) % 24) - 12;
const ZONE = `Etc/GMT${ahead > 0 ? "-" : "+"}${Math.abs(ahead)}`;
const TODAY = dayIn(new Date(), ZONE);
const MONDAY = mondayOf(TODAY);

export const COMPANIES: SeedCompany[] = (
  [
    ["busy", "Busy Look Co.", "Bea Busy"],
    ["crowded", "Crowded Look Co.", "Cam Crowded"],
    ["quiet", "Quiet Look Co.", "Quinn Quiet"],
  ] as const
).map(([key, companyName, adminName]) => ({
  companyId: COMPANY[key],
  companyName,
  timezone: ZONE,
  adminEmail: EMAILS[key],
  adminName,
}));

const made = <T extends { result: string }>(answer: T, planned: T["result"]): T => {
  if (answer.result !== planned)
    throw new Error(`planned ${planned}, answered ${JSON.stringify(answer)}`);
  return answer;
};

const makeCaller = createCallerFactory(appRouter);
// One pair for every jobsite with a location, and a clock tap within its circle.
const PLACE = { lat: 41.824, lng: -71.4128 };

// The calls one company's rows are made by. `mailer` stands where the mail service would: it
// answers and sends nothing.
function office(app: Db, admin: string) {
  const as = (email: string, mailer?: Mailer) =>
    makeCaller(
      createContext({
        db: app,
        identity: { subject: `dev:${email}`, email, emailVerified: true },
        directory: localDirectory,
        reporter: logReporter,
        requestId: randomUUID(),
        getAppUrl: "https://look.invalid/get",
        ...(mailer !== undefined && { mailer }),
      }),
    );
  const api = as(admin);
  return {
    api,
    // The office's own calls where the mail service takes a message, and where it does not.
    mailed: as(admin, {
      send: () => Promise.resolve({ ok: true, messageId: null }),
    }),
    refused: as(admin, {
      send: () => Promise.resolve({ ok: false, failure: "provider_unreachable" }),
    }),
    async invite(who: Person, name: string, phone?: string, email = true) {
      made(
        await api.people.invite({
          id: PERSON[who],
          name,
          role: "worker",
          ...(phone !== undefined && { phone }),
          ...(email && { email: `${who}@look.invalid` }),
        }),
        "invited",
      );
    },
    async customer(key: keyof typeof CUSTOMER, name: string, address: string) {
      made(
        await api.customer.create({
          id: CUSTOMER[key],
          name,
          address,
          phone: "(401) 555-0190",
          email: `${key}@look.invalid`,
          notes: null,
        }),
        "created",
      );
    },
    async job(
      id: string,
      customer: keyof typeof CUSTOMER,
      name: string,
      address: string | null,
      located = true,
    ) {
      made(
        await api.job.create({
          id,
          customerId: CUSTOMER[customer],
          name,
          address,
          notes: null,
          location: located ? { ...PLACE, radiusM: 150 } : null,
        }),
        "created",
      );
    },
    // One person's shift at the same hours on each of the days; `id` is the first one's.
    async shift(who: Person, jobId: string, hours: Hours, days: string[], id = uuidv7()) {
      const answer = await api.shift.create({
        userId: PERSON[who],
        jobId,
        expectedStart: hours[0],
        expectedEnd: hours[1],
        days: days.map((workDate, n) => ({ id: n === 0 ? id : uuidv7(), workDate })),
      });
      if (answer.result !== "planned") throw new Error(JSON.stringify(answer));
      for (const day of answer.days) made(day, "created");
    },
    async copyInto(weekStart: string) {
      const { fingerprint } = await api.shift.copyPreview({ weekStart });
      made(
        await api.shift.copyConfirm({
          copyId: uuidv7(),
          weekStart,
          fingerprint,
        }),
        "copied",
      );
    },
    // Taps a phone kept and sent later, each at its own time; their ids come back.
    async clock(
      who: Person,
      job: Job,
      workDate: string,
      ...taps: ["started" | "paused" | "resumed" | "ended", string][]
    ) {
      const records = taps.map(([type, minute]) => {
        const clientTimestamp = instantNear(workDate, minute, ZONE);
        return {
          id: uuidv7(clientTimestamp.getTime()),
          kind: "labor_event" as const,
          schemaVersion: 1 as const,
          payload: {
            workerId: PERSON[who],
            jobId: JOB[job],
            type,
            clientTimestamp,
            location:
              type === "started" || type === "ended" ? { ...PLACE, accuracyM: 12 } : null,
            timeSetByUser: false,
            capturedOffline: true,
          },
        };
      });
      const { results } = await as(`${who}@look.invalid`).sync.push({
        protocolVersion: 1,
        deviceNow: new Date(),
        records,
      });
      for (const result of results) made(result, "accepted");
      return records.map((r) => r.id);
    },
    // A draft with its lines, whose total is `cents`; none makes it a draft with no lines.
    async draft(key: Invoice, jobId: string, cents: number, dueOn: string | null = null) {
      const invoiceId = INVOICE[key];
      made(
        await api.invoice.create({ id: invoiceId, jobId, currency: "USD" }),
        "created",
      );
      if (cents === 0) return;
      const line = (description: string, quantity: string, unitPriceCents: number) => ({
        id: uuidv7(),
        description,
        quantity,
        unit: null,
        unitPriceCents,
        workDate: null,
      });
      made(
        await api.invoice.update({
          invoiceId,
          taxCents: 0,
          dueOn,
          lines: [
            line("Walls, two coats", "1", cents - 45_000),
            line("Trim and doors", "10", 4_500),
          ],
        }),
        "saved",
      );
    },
    async issue(key: Invoice) {
      made(await api.invoice.issue({ invoiceId: INVOICE[key] }), "issued");
    },
    async pay(key: Invoice, amountCents: number) {
      const id = uuidv7();
      made(
        await api.invoice.recordPayment({
          id,
          invoiceId: INVOICE[key],
          amountCents,
          paidOn: TODAY,
          method: "check",
          note: "Check 1042",
        }),
        "recorded",
      );
      return id;
    },
  };
}

async function busy(app: Db): Promise<void> {
  const o = office(app, EMAILS.busy);
  await o.api.company.update({
    address: "5 Look Way, Providence, RI",
    phone: "(401) 555-0100",
    email: "office@look.invalid",
    paymentInstructions: "Check to Busy Look Co.",
  });

  await o.invite("rosa", "Rosa Medina", "+14015550110");
  await o.invite("dev", "Dev Patel", "+14015550111");
  await o.invite("grace", "Grace Kim", "+14015550112");
  await o.invite("paul", "Paul Okafor", "+14015550113");
  await o.invite("nina", "Nina Volkov");
  await o.invite("hugo", "Hugo Santos", "+14015550114");
  await o.invite("iris", "Iris Chen", "+14015550115");
  await o.invite("walt", "Walt Jensen", "+14015550116");
  await o.invite("noel", "Noel Baptiste", "+14015550119");
  await o.invite("abel", "Abel Ortiz", "+14015550117", false);
  await o.invite("tess", "Tess Moran");
  await o.invite("ben", "Ben Castro");

  await o.customer("alder", "Alder House", "14 Elm St, Providence, RI");
  await o.customer("harbor", "Harbor Lofts Association", "200 Water St, Providence, RI");
  await o.customer("cedar", "Cedar Hill School", "31 Cedar Ave, Warwick, RI");
  await o.customer("mill", "Mill Street Partners", "8 Mill St, Pawtucket, RI");
  await o.customer("dock", "Old Dock Storage", "1 Dock St, Bristol, RI");
  await o.job(JOB.elm, "alder", "Elm Street exterior", "14 Elm St, Providence, RI");
  await o.job(JOB.lofts, "harbor", "Harbor lofts, unit 3A", "200 Water St, Unit 3A");
  await o.job(JOB.school, "cedar", "Cedar school hallway", "31 Cedar Ave, Warwick, RI");
  await o.job(JOB.mill, "mill", "Mill office suite", "8 Mill St, Pawtucket, RI");
  await o.job(JOB.quarry, "mill", "Quarry garage", "2 Quarry Rd, Pawtucket, RI");
  await o.job(JOB.row, "harbor", "Garden row repaint", "210 Water St, Providence, RI");
  await o.job(JOB.porch, "alder", "Birch lane porch", "3 Birch Ln, Cranston, RI");
  await o.job(JOB.fence, "alder", "Pine court fence", null, false);
  await o.job(JOB.dock, "dock", "Dock office roof", "1 Dock St, Bristol, RI");

  // Walt's shift of a week ago, copied into this week: the copy his clock-in locks.
  await o.shift("walt", JOB.elm, ["06:00", "14:00"], [addDays(TODAY, -7)]);
  await o.copyInto(MONDAY);
  await o.shift("rosa", JOB.elm, ["07:00", "17:00"], [TODAY], SHIFT.rosa);
  await o.shift("dev", JOB.lofts, ["07:00", "15:30"], [TODAY]);
  await o.shift("paul", JOB.lofts, ["05:00", "07:00"], [TODAY]);
  await o.shift("paul", JOB.elm, ["07:15", "09:00"], [TODAY], SHIFT.paul);
  await o.shift("nina", JOB.lofts, ["07:00", "15:30"], [TODAY]);
  await o.shift("hugo", JOB.elm, ["08:00", "16:30"], [TODAY]);
  await o.shift("iris", JOB.fence, ["16:00", "20:00"], [TODAY], SHIFT.iris);
  const others = [0, 1, 2, 3, 4]
    .map((n) => addDays(MONDAY, n))
    .filter((day) => day !== TODAY);
  await o.shift("rosa", JOB.elm, ["07:00", "15:30"], others);
  await o.shift("dev", JOB.lofts, ["07:00", "15:30"], others);

  // Last week's hours, and Grace's of yesterday, with no shift behind them: written before
  // the schedule is asked, which would mark them.
  for (const [who, job] of [
    ["rosa", "elm"],
    ["dev", "lofts"],
    ["paul", "school"],
    ["hugo", "mill"],
  ] as const)
    for (let n = 0; n < 5; n++)
      await o.clock(
        who,
        job,
        addDays(MONDAY, n - 7),
        ["started", "07:00"],
        ["paused", "12:00"],
        ["resumed", "12:30"],
        ["ended", "15:30"],
      );
  await o.clock("grace", "lofts", addDays(TODAY, -1), ["started", "07:04"]);

  // From here a clock-in locks the shift it falls in.
  await o.api.company.update({ scheduleEnforced: true });
  await o.clock("rosa", "elm", TODAY, ["started", "06:58"]);
  await o.clock("dev", "lofts", TODAY, ["started", "07:01"], ["paused", "09:40"]);
  await o.clock("walt", "elm", TODAY, ["started", "06:00"], ["ended", "08:00"]);
  made(await o.api.people.setRole({ userId: PERSON.walt, role: "admin" }), "updated");
  await o.clock("paul", "lofts", TODAY, ["started", "05:02"], ["ended", "07:00"]);
  await o.clock("paul", "elm", TODAY, ["started", "07:15"], ["ended", "09:00"]);
  // A tap too many after his last shift, voided since.
  const [mistaken] = await o.clock(
    "paul",
    "elm",
    TODAY,
    ["started", "09:05"],
    ["ended", "09:20"],
  );
  made(
    await o.api.labor.correct({
      workerId: PERSON.paul,
      operations: [{ kind: "void", id: uuidv7(), voidsEventId: mistaken! }],
    }),
    "accepted",
  );
  // Next week's copy, which nobody has clocked in on.
  await o.copyInto(addDays(MONDAY, 7));

  for (const job of ["school", "mill", "quarry", "row"] as const)
    made(await o.api.job.setStatus({ jobId: JOB[job], status: "complete" }), "updated");
  await o.draft("draft", JOB.lofts, 182_000);
  await o.draft("blank", JOB.fence, 0);
  await o.draft("sent", JOB.school, 264_000);
  await o.draft("overdue", JOB.row, 310_000, addDays(TODAY, -14));
  await o.draft("part", JOB.row, 150_000);
  await o.draft("paid", JOB.mill, 98_000);
  await o.draft("void", JOB.row, 75_000);
  await o.draft("reversed", JOB.row, 120_000);
  for (const key of ["sent", "overdue", "part", "paid", "void", "reversed"] as const)
    await o.issue(key);
  const send = (key: Invoice, to: string) => ({
    id: uuidv7(),
    invoiceId: INVOICE[key],
    to,
  });
  made(await o.mailed.invoice.send(send("sent", "cedar@look.invalid")), "sent");
  made(await o.mailed.invoice.send(send("overdue", "harbor@look.invalid")), "sent");
  made(await o.refused.invoice.send(send("overdue", "harbor@look.invalid")), "failed");
  await o.pay("part", 50_000);
  await o.pay("paid", 98_000);
  const paymentId = await o.pay("reversed", 120_000);
  made(
    await o.api.invoice.reversePayment({
      id: uuidv7(),
      paymentId,
      note: "The check came back",
    }),
    "reversed",
  );
  made(await o.api.invoice.void({ invoiceId: INVOICE.void }), "voided");

  const invitation = (who: Person) => ({ id: uuidv7(), userId: PERSON[who] });
  made(
    await o.api.people.noteInvitation({ ...invitation("abel"), act: "copied" }),
    "noted",
  );
  made(await o.refused.people.sendInvitation(invitation("tess")), "failed");
  made(await o.mailed.people.sendInvitation(invitation("ben")), "sent");
  made(await o.api.people.deactivate({ userId: PERSON.noel }), "updated");
  made(await o.api.job.setStatus({ jobId: JOB.dock, status: "archived" }), "updated");
  made(await o.api.customer.deactivate({ customerId: CUSTOMER.dock }), "updated");
  const hugo = { userId: PERSON.hugo };
  made(await o.api.people.setSignInPhone({ ...hugo, phone: "+14015550118" }), "changed");
  made(
    await o.api.people.setEmail({ ...hugo, email: "hugo.santos@look.invalid" }),
    "changed",
  );
}

async function crowded(app: Db): Promise<void> {
  const o = office(app, EMAILS.crowded);
  await o.invite("kit", "Kit Novak", "+14015550120");
  await o.customer("wharf", "Wharf Building Trust", "1 Wharf St, Providence, RI");
  const units = Array.from({ length: 12 }, () => uuidv7());
  for (const [n, jobId] of units.entries()) {
    await o.job(jobId, "wharf", `Wharf building, unit ${n + 1}`, null, false);
    const at = (minutes: number) =>
      `${18 + Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}`;
    await o.shift("kit", jobId, [at(n * 20), at((n + 1) * 20)], [TODAY]);
  }
  const late = [
    ["joan", "Joan Ellis", "+14015550121"],
    ["omar", "Omar Reyes", "+14015550122"],
    ["lena", "Lena Fischer", "+14015550123"],
  ] as const;
  for (const [who, name, phone] of late) {
    await o.invite(who, name, phone);
    await o.shift(who, units[0]!, ["07:00", "15:30"], [TODAY]);
  }
  await o.draft("crowded", units[0]!, 90_000);
}

async function quiet(app: Db): Promise<void> {
  const o = office(app, EMAILS.quiet);
  await o.invite("sol", "Sol Rivera", "+14015550130");
  await o.customer("calm", "Calm Bay Inn", "77 Bay Rd, Bristol, RI");
  await o.job(JOB.calm, "calm", "Bay view rooms", "77 Bay Rd, Bristol, RI");
}

export async function writeRows(app: Db): Promise<void> {
  await busy(app);
  await crowded(app);
  await quiet(app);
}
