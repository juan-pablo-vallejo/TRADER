// The calls this build sends, recorded through the phone's own client (src/api.ts,
// createApi) as they go on the wire, for packages/api/test/contract to send to every later
// server. A released build is used for weeks, so each one's calls are kept beside the others
// under builds/<date>-<commit>/, and the server must answer every one without BAD_REQUEST or
// `invalid_record` (replay.test.ts) and do what it asks (accepted.test.ts, whose database
// holds what the constants below name): "The phone's contract", docs/ARCHITECTURE.md.
// The inputs are built the way the screens and the sync engine build them. The commit in a
// directory's name is the first whose phone source sends exactly its calls. A kept build's
// file is never rewritten: when what the phone sends changes, BUILD_DIR names a new
// directory, after the commit that changes it, and the old one stays for the builds still
// installed, so `vitest -u` here is a decision. The next run of answers.test.ts there keeps
// the shape of the new build's answers beside its calls.
import { mondayOf } from "@trader/api/contract";
import { keyCheck } from "../src/biometric-rules";
import { expect, it, vi } from "vitest";

// React Native's own module does not load in a test; admin/schedule.ts needs none of it.
vi.mock("react-native", () => ({ useWindowDimensions: () => ({}) }));

import { amountText, centsOf, reopenWrite, trySend } from "../src/admin/invoices";
import {
  editOf,
  endEarlyOffered,
  restoreOf,
  type WeekShift,
} from "../src/admin/schedule";
import { createApi } from "../src/api";
import { createMinter } from "../src/ids";
import { recordsFor } from "../src/sync/clock";
import { heldWrite, nextSend } from "../src/sync/crew";

const BUILD_DIR = "../../../packages/api/test/contract/builds/2026-12-16-b84e49c";
const T = Date.UTC(2026, 10, 24, 14, 0, 0);
// T on the company's clock (America/New_York).
const NOW = { day: "2026-11-24", minute: "09:00" };
const WORKER = "01900000-0000-7000-8000-000000000001";
const OTHER = "01900000-0000-7000-8000-000000000002";
const JOB = "01900000-0000-7000-8000-00000000000a";
const OTHER_JOB = "01900000-0000-7000-8000-00000000000b";
const SHIFT = "01900000-0000-7000-8000-0000000000b1";
const INVOICE = "01900000-0000-7000-8000-0000000000c1";

type Sent = { path: string; type: "query" | "mutation"; input: unknown };

it("records every call this build makes, as sent", async () => {
  const sent: Sent[] = [];
  const recording: typeof fetch = async (input, init) => {
    const url = new URL(String(input));
    const path = url.pathname.split("/").at(-1)!;
    const query = init?.method !== "POST";
    // One call per request here (each is awaited alone), unbatched as `?batch=1&input={"0":…}`.
    const raw = query ? url.searchParams.get("input") : String(init?.body);
    const batch = JSON.parse(raw ?? "{}") as Record<string, unknown>;
    sent.push({ path, type: query ? "query" : "mutation", input: batch["0"] ?? null });
    return Promise.reject(new Error("recorded"));
  };
  const api = createApi("https://api.test", () => ({}), recording);
  const call = (p: Promise<unknown>) => p.catch(() => undefined);
  const mint = createMinter((n) => new Uint8Array(n).fill(9));
  const newId = () => mint(T);

  // Signing in and the sync engine (sync/provider.tsx).
  await call(api.me.get.query());
  // After a sign-in by the phone's key (ui/phone-sign-in.tsx, keyCheck).
  await call(api.me.get.query(keyCheck("biometric", new Date(T).toISOString())));
  await call(api.status.get.query({ protocolVersion: 1, platform: "ios", build: 1 }));
  const records = recordsFor(
    { action: "start", jobId: JOB },
    { status: "off" },
    {
      me: WORKER,
      now: T,
      reading: T - 30_000,
      location: { lat: 41.82, lng: -71.41, accuracyM: 8 },
      mint,
    },
  );
  await call(
    api.sync.push.mutate({
      protocolVersion: 1,
      deviceNow: new Date(T + 1000),
      records: records.map((r) => ({
        id: r.id,
        kind: "labor_event" as const,
        schemaVersion: 1,
        payload: r.payload,
      })),
    }),
  );
  await call(api.sync.pull.query({ protocolVersion: 1 }));
  // Me (app/(tabs)/me.tsx), and adding an email to sign in with (ui/add-email.tsx).
  await call(api.me.update.mutate({ name: "Luis Herrera", phone: "+14015550101" }));
  await call(api.me.update.mutate({ name: "Luis Herrera", phone: null }));
  await call(api.me.sendEmailCode.mutate({ email: "luis@example.com", language: "es" }));
  await call(api.me.addEmail.mutate({ code: "123456" }));
  // The Crew tab (app/(tabs)/crew.tsx, ui/admin-today.tsx).
  await call(api.overview.today.query());
  await call(
    api.shift.moveToday.mutate({
      id: mint(T),
      userId: OTHER,
      jobId: JOB,
      at: "11:30",
      expectedEnd: "15:30",
    }),
  );
  await call(
    api.job.setLocation.mutate({
      jobId: JOB,
      location: { lat: 41.82, lng: -71.41, radiusM: 150 },
    }),
  );
  // The add-a-shift form, from Schedule or Crew (ui/add-shift.tsx).
  await call(api.people.list.query());
  await call(api.shift.week.query({ weekStart: mondayOf(NOW.day) }));
  const add = nextSend(
    heldWrite(newId()),
    [OTHER, JOB, "07:00", "15:30", NOW.day],
    NOW.minute,
    newId,
  );
  await call(
    api.shift.create.mutate({
      userId: OTHER,
      jobId: JOB,
      expectedStart: "07:00",
      expectedEnd: "15:30",
      days: [{ id: add.id, workDate: NOW.day }],
    }),
  );
  // The Schedule tab (app/(tabs)/schedule.tsx): an edit of the hours, one that gives the
  // shift to another person on another job and day, each with its Undo (admin/schedule.ts,
  // editOf), a removal and its Undo (restoreOf), an early end, and an added shift's Undo.
  const shift = {
    id: SHIFT,
    workDate: NOW.day,
    expectedStart: "07:00",
    expectedEnd: "15:30",
    worker: { id: OTHER, name: "Ana Ruiz", active: true },
    job: { id: JOB, name: "Elm St", status: "open", located: true },
    mayClockIn: true,
    blockedBy: null,
    locked: false,
    copyId: null,
  } as WeekShift;
  // The sheet as it opens on the shift, and what is chosen on it.
  const sheet = {
    workDate: shift.workDate,
    expectedStart: shift.expectedStart,
    expectedEnd: shift.expectedEnd,
    userId: shift.worker.id,
    jobId: shift.job.id,
  };
  for (const saved of [
    { ...sheet, expectedEnd: "14:00" },
    { ...sheet, workDate: "2026-11-25", userId: WORKER, jobId: OTHER_JOB },
  ]) {
    const { to, back } = editOf(shift, saved);
    await call(api.shift.update.mutate(to));
    await call(api.shift.update.mutate(back));
  }
  await call(api.shift.remove.mutate({ shiftId: shift.id }));
  await call(api.shift.create.mutate(restoreOf(shift, newId)));
  await call(
    api.shift.endEarly.mutate({
      shiftId: shift.id,
      expectedEnd: endEarlyOffered(shift, NOW),
    }),
  );
  await call(api.shift.remove.mutate({ shiftId: add.id }));
  // The Invoices tab (app/(tabs)/invoices/index.tsx and [id].tsx): the list and its
  // figures, one invoice, a payment, an email and its PDF.
  await call(api.invoice.list.query());
  await call(api.invoice.totals.query());
  await call(api.invoice.read.query({ invoiceId: INVOICE }));
  const paid = amountText(125_000);
  const pay = reopenWrite(
    undefined,
    { paid, paidOn: NOW.day, method: "check" as const, memo: "" },
    newId,
  );
  const cents = centsOf(pay.form.paid)!;
  const paying = trySend(pay.write, [String(cents), NOW.day, "check", ""], newId);
  if ("reread" in paying) throw new Error("a first send is never read again");
  await call(
    api.invoice.recordPayment.mutate({
      id: paying.send.id,
      invoiceId: INVOICE,
      amountCents: cents,
      paidOn: NOW.day,
      method: "check",
      note: null,
    }),
  );
  const address = "customer@example.com";
  const emailing = trySend(
    reopenWrite(undefined, { to: address }, newId).write,
    [address],
    newId,
  );
  if ("reread" in emailing) throw new Error("a first send is never read again");
  await call(
    api.invoice.send.mutate({ id: emailing.send.id, invoiceId: INVOICE, to: address }),
  );
  await call(api.invoice.pdf.query({ invoiceId: INVOICE }));
  // The Demo sign-in (ui/phone-sign-in.tsx).
  await call(api.demo.signIn.mutate({ phone: "+14015550100", code: "a-long-demo-code" }));

  await expect(`${JSON.stringify(sent, null, 2)}\n`).toMatchFileSnapshot(
    `${BUILD_DIR}/calls.json`,
  );
});
