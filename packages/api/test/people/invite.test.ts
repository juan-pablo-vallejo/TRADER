// people.invite — a users row with a sign-in number, an email, or both, name and
// role, worker unless named, bound by the first sign-in verified for either address; a second
// use of an address in the company is `email_taken` or `phone_taken` with nothing written and
// no error; the person admitted at the identity provider in the same transaction; admin only.
import type { Db } from "@trader/db";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { createContext } from "../../src/core/context";
import { localDirectory, type IdentityDirectory } from "../../src/core/identity";
import { createCallerFactory } from "../../src/core/trpc";
import { appRouter } from "../../src/router";
import {
  appCaller,
  disposableDb,
  failure,
  http,
  identity,
  member,
  outcome,
  phoneIdentity,
  quietReporter,
  REQUEST_ID,
  testPhone,
  userCount,
  uuidv7,
  waitForLockWait,
  userRow,
  world,
  type World,
} from "../helpers";

// A database of its own (helpers.ts, disposableDb). Each test's world stays until the database
// is dropped.
let D: Awaited<ReturnType<typeof disposableDb>>;
let owner: Db;
let app: Db;
let w: World;

beforeAll(async () => {
  D = await disposableDb();
  owner = D.owner;
  app = D.app();
}, 60_000);
beforeEach(async () => {
  w = await world(owner);
});
afterAll(async () => {
  await D.drop();
}, 60_000);

type Sent = Parameters<ReturnType<typeof appCaller>["people"]["invite"]>[0];
type Input = Omit<Sent, "id"> & { id?: string };
// The office's own id, unless the test names one.
const invite = (who: unknown, input: Input) =>
  appCaller(app, who).people.invite({ id: uuidv7(), ...input });

// The same call with a directory of the test's own: what the provider was told, or a
// provider that refuses.
const inviteThrough = (who: unknown, input: Input, directory: IdentityDirectory) =>
  createCallerFactory(appRouter)(
    createContext({
      db: app,
      identity: who,
      directory,
      reporter: quietReporter,
      requestId: REQUEST_ID,
    }),
  ).people.invite({ id: uuidv7(), ...input });

const recordingDirectory = () => {
  const admitted: { email: string | null; phone: string | null }[] = [];
  // The row's own id is told too (its own test, below); most tests read the addresses.
  const ids: string[] = [];
  const directory: IdentityDirectory = {
    ...localDirectory,
    admit: ({ id, email, phone }) => {
      ids.push(id);
      admitted.push({ email, phone });
      return Promise.resolve();
    },
  };
  return { admitted, ids, directory };
};

// An E.164 number as an admin might type it.
const typed = (e164: string) =>
  `(${e164.slice(2, 5)}) ${e164.slice(5, 8)}-${e164.slice(8)}`;

describe("people.invite", () => {
  it("inserts a worker invitation that the first sign-in with that email binds", async () => {
    const admin = await member(owner, w, "a", "admin");
    const email = `new-${w.run}@co.test`;
    const answer = await invite(admin.who, {
      email,
      phone: testPhone(),
      name: "  New Person ",
    });
    expect(answer).toMatchObject({
      result: "invited",
      user: {
        email,
        name: "New Person",
        role: "worker",
        invited: true,
        deactivatedAt: null,
      },
    });
    if (answer.result !== "invited") throw new Error("unreachable");
    expect(await userRow(owner, answer.user.id)).toMatchObject({
      company_id: w.a.companyId,
      identity_subject: null,
    });
    const me = await appCaller(app, identity(`sub-new-${w.run}`, email)).me.get();
    expect(me.id).toBe(answer.user.id);
    const rows = await appCaller(app, admin.who).people.list();
    expect(rows.find((r) => r.id === answer.user.id)).toMatchObject({ invited: false });
  });

  it("takes the role named", async () => {
    const admin = await member(owner, w, "a", "admin");
    const answer = await invite(admin.who, {
      email: `second-admin-${w.run}@co.test`,
      phone: testPhone(),
      name: "Second",
      role: "admin",
    });
    expect(answer).toMatchObject({ result: "invited", user: { role: "admin" } });
  });

  it("answers email_taken for an email of this company, whatever its case, writing nothing", async () => {
    const admin = await member(owner, w, "a", "admin");
    const before = await userCount(owner, [w.a.companyId]);
    for (const email of [w.a.boundEmail, w.a.boundEmail.toUpperCase()]) {
      expect(
        await invite(admin.who, { email, phone: testPhone(), name: "Again" }),
      ).toEqual({
        result: "rejected",
        code: "email_taken",
      });
    }
    expect(await userCount(owner, [w.a.companyId])).toBe(before);
  });

  it("invites the same email in another company", async () => {
    const adminB = await member(owner, w, "b", "admin");
    const answer = await invite(adminB.who, {
      email: w.a.boundEmail,
      phone: testPhone(),
      name: "Same email",
    });
    expect(answer).toMatchObject({ result: "invited", user: { email: w.a.boundEmail } });
    if (answer.result !== "invited") throw new Error("unreachable");
    expect(await userRow(owner, answer.user.id)).toMatchObject({
      company_id: w.b.companyId,
    });
  });

  it("inserts an invitation by number alone that a sign-in with that number binds", async () => {
    const admin = await member(owner, w, "a", "admin");
    const phone = testPhone();
    const answer = await invite(admin.who, { phone: typed(phone), name: "Field Worker" });
    expect(answer).toMatchObject({
      result: "invited",
      user: {
        email: null,
        signInPhone: phone,
        phone: null,
        role: "worker",
        invited: true,
      },
    });
    if (answer.result !== "invited") throw new Error("unreachable");
    expect(await userRow(owner, answer.user.id)).toMatchObject({
      company_id: w.a.companyId,
      email: null,
      sign_in_phone: phone,
      phone: null,
      identity_subject: null,
    });
    // Another number is no one; the number itself is this row, once.
    const stranger = phoneIdentity(`sub-stranger-${w.run}`, testPhone());
    expect(await outcome(appCaller(app, stranger).me.get())).toBe("UNAUTHORIZED");
    const me = await appCaller(app, phoneIdentity(`sub-field-${w.run}`, phone)).me.get();
    expect(me).toMatchObject({ id: answer.user.id, email: null, signInPhone: phone });
    const second = phoneIdentity(`sub-field-2-${w.run}`, phone);
    expect(await outcome(appCaller(app, second).me.get())).toBe("UNAUTHORIZED");
  });

  it("takes a number and an email together", async () => {
    const admin = await member(owner, w, "a", "admin");
    const phone = testPhone();
    const email = `both-${w.run}@co.test`;
    const answer = await invite(admin.who, { email, phone, name: "Both", role: "admin" });
    expect(answer).toMatchObject({
      result: "invited",
      user: { email, signInPhone: phone, role: "admin" },
    });
  });

  it("stores a number in E.164 however it is typed, and answers phone_taken for each other form", async () => {
    const admin = await member(owner, w, "a", "admin");
    const phone = testPhone();
    const ten = phone.slice(2);
    const forms = [
      `${ten.slice(0, 3)}.${ten.slice(3, 6)}.${ten.slice(6)}`,
      ten,
      `1-${ten.slice(0, 3)}-${ten.slice(3, 6)}-${ten.slice(6)}`,
      `+1 ${typed(phone)}`,
      phone,
    ];
    const first = await invite(admin.who, { phone: forms[0]!, name: "First" });
    expect(first).toMatchObject({ result: "invited", user: { signInPhone: phone } });
    const before = await userCount(owner, [w.a.companyId]);
    for (const form of forms) {
      expect(await invite(admin.who, { phone: form, name: "Again" })).toEqual({
        result: "rejected",
        code: "phone_taken",
      });
    }
    // A new email beside the held number is still the number's refusal; a held email beside
    // it is named first.
    expect(
      await invite(admin.who, { phone, email: `fresh-${w.run}@co.test`, name: "Again" }),
    ).toEqual({ result: "rejected", code: "phone_taken" });
    expect(
      await invite(admin.who, { phone, email: w.a.boundEmail, name: "Again" }),
    ).toEqual({ result: "rejected", code: "email_taken" });
    expect(await userCount(owner, [w.a.companyId])).toBe(before);
  });

  it("invites the same number in another company, and then it binds in neither", async () => {
    const adminA = await member(owner, w, "a", "admin");
    const adminB = await member(owner, w, "b", "admin");
    const phone = testPhone();
    const a = await invite(adminA.who, { phone, name: "Here" });
    const b = await invite(adminB.who, { phone, name: "There" });
    if (a.result !== "invited" || b.result !== "invited") throw new Error("unreachable");
    expect(await userRow(owner, b.user.id)).toMatchObject({ company_id: w.b.companyId });
    const who = phoneIdentity(`sub-two-${w.run}`, phone);
    expect(await outcome(appCaller(app, who).me.get())).toBe("UNAUTHORIZED");
    for (const id of [a.user.id, b.user.id]) {
      expect(await userRow(owner, id)).toMatchObject({ identity_subject: null });
    }
  });

  it("refuses no address at all, or a number that is not a United States or Canada one", async () => {
    const admin = await member(owner, w, "a", "admin");
    const before = await userCount(owner, [w.a.companyId]);
    for (const input of [
      { name: "Nobody" },
      { phone: "", name: "Name" },
      { phone: "555-0100", name: "Name" },
      { phone: "+44 1632 960100", name: "Name" },
      { phone: "+52 55 1234 5678", name: "Name" },
      // Ten digits, but written with another country's prefix: not read as a +1 number.
      { phone: "+40 1234 5678", name: "Name" },
      { phone: "(101) 555-0100", name: "Name" },
      { phone: "2-401-555-0100", name: "Name" },
      { email: `x-${w.run}@co.test`, phone: "not a number", name: "Name" },
    ]) {
      expect(await outcome(invite(admin.who, input as Input))).toBe("BAD_REQUEST");
    }
    expect(await userCount(owner, [w.a.companyId])).toBe(before);
  });

  it("refuses a blank name, a bad email or an unknown field with BAD_REQUEST", async () => {
    const admin = await member(owner, w, "a", "admin");
    for (const input of [
      { phone: testPhone(), name: "   " },
      { phone: testPhone(), email: "not an email", name: "Name" },
      { phone: testPhone(), name: "Name", companyId: w.b.companyId },
    ]) {
      expect(await outcome(invite(admin.who, input as Input))).toBe("BAD_REQUEST");
    }
  });

  it("is admin only, over HTTP too", async () => {
    const input = { phone: testPhone(), name: "Gate" };
    const worker = await member(owner, w, "a", "worker");
    expect(await outcome(invite(worker.who, input))).toBe("FORBIDDEN");
    expect(await outcome(invite(null, input))).toBe("UNAUTHORIZED");
    const r = await http(
      app,
      worker.who,
      [{ path: "people.invite", input, mutation: true }],
      {
        router: appRouter,
      },
    );
    expect({ status: r.status, ...failure(r.results[0]) }).toMatchObject({
      status: 403,
      code: "FORBIDDEN",
    });
  });

  it("invites by email alone, and the first sign-in with that email binds it", async () => {
    const admin = await member(owner, w, "a", "admin");
    const { admitted, directory } = recordingDirectory();
    const email = `only-${w.run}@co.test`;
    const answer = await inviteThrough(
      admin.who,
      { email, name: "Email Only" },
      directory,
    );
    expect(answer).toMatchObject({
      result: "invited",
      user: { email, signInPhone: null, invited: true },
    });
    if (answer.result !== "invited") throw new Error("unreachable");
    // The provider is told of the email and of no number.
    expect(admitted).toEqual([{ email, phone: null }]);
    const me = await appCaller(app, identity(`sub-only-${w.run}`, email)).me.get();
    expect(me.id).toBe(answer.user.id);
    // And the same email twice in the company is taken, as a number is.
    expect(await inviteThrough(admin.who, { email, name: "Again" }, directory)).toEqual({
      result: "rejected",
      code: "email_taken",
    });
  });

  it("tells the provider the row's own id, so its login can be found by it later", async () => {
    const admin = await member(owner, w, "a", "admin");
    const { ids, directory } = recordingDirectory();
    const answer = await inviteThrough(
      admin.who,
      { phone: testPhone(), name: "Tagged" },
      directory,
    );
    if (answer.result !== "invited") throw new Error("unreachable");
    expect(ids).toEqual([answer.user.id]);
  });

  it("admits the person at the provider with the stored number, and the email when given", async () => {
    const admin = await member(owner, w, "a", "admin");
    const { admitted, directory } = recordingDirectory();
    const first = testPhone();
    const second = testPhone();
    const email = `both-${w.run}@co.test`;
    await inviteThrough(admin.who, { phone: typed(first), name: "By Number" }, directory);
    await inviteThrough(
      admin.who,
      { phone: second, email: email.toUpperCase(), name: "By Both" },
      directory,
    );
    // The number as it is stored and will be matched, never as it was typed.
    expect(admitted).toEqual([
      { email: null, phone: first },
      { email: email.toUpperCase(), phone: second },
    ]);
  });

  it("tells the provider nothing when the address is already taken", async () => {
    const admin = await member(owner, w, "a", "admin");
    const { admitted, directory } = recordingDirectory();
    const phone = testPhone();
    await inviteThrough(admin.who, { phone, name: "First" }, directory);
    expect(await inviteThrough(admin.who, { phone, name: "Second" }, directory)).toEqual({
      result: "rejected",
      code: "phone_taken",
    });
    expect(
      await inviteThrough(
        admin.who,
        { phone: testPhone(), email: w.a.boundEmail, name: "Third" },
        directory,
      ),
    ).toEqual({ result: "rejected", code: "email_taken" });
    expect(admitted).toEqual([{ email: null, phone }]);
  });

  it("invites no one when the provider cannot be told", async () => {
    const admin = await member(owner, w, "a", "admin");
    const before = await userCount(owner, [w.a.companyId]);
    const refusing: IdentityDirectory = {
      ...localDirectory,
      admit: () => Promise.reject(new Error("the provider refused")),
    };
    expect(
      await outcome(
        inviteThrough(admin.who, { phone: testPhone(), name: "Unadmitted" }, refusing),
      ),
    ).toBe("INTERNAL_SERVER_ERROR");
    expect(await userCount(owner, [w.a.companyId])).toBe(before);
  });
});

// The failure: an office writer that does not re-read its caller under a lock, and whose
// retry after a dropped response answers "taken" for its own invitation.
describe("people.invite, the caller and a retry", () => {
  it("re-reads the caller under lock: a deactivation committed while it waited refuses", async () => {
    const admin = await member(owner, w, "a", "admin");
    const before = await userCount(owner, [w.a.companyId]);
    let result!: Promise<string>;
    await owner.transaction(async (tx) => {
      await tx.execute(sql`select 1 from users where id = ${admin.id} for update`);
      result = outcome(invite(admin.who, { phone: testPhone(), name: "Late" }));
      await waitForLockWait(owner, '%from "users"%for share%');
      await tx.execute(
        sql`update users set deactivated_at = now() where id = ${admin.id}`,
      );
    });
    expect(await result).toBe("UNAUTHORIZED");
    expect(await userCount(owner, [w.a.companyId])).toBe(before);
  });

  it("answers a retry of the same invitation as the first call, admitting once", async () => {
    const admin = await member(owner, w, "a", "admin");
    const { ids, directory } = recordingDirectory();
    const input = { id: uuidv7(), phone: testPhone(), name: "Retried" };
    const first = await inviteThrough(admin.who, input, directory);
    expect(first).toMatchObject({ result: "invited", user: { id: input.id } });
    const again = await inviteThrough(admin.who, input, directory);
    expect(again).toEqual(first);
    expect(ids).toEqual([input.id]);
    // Another invitation for the same number is still taken.
    expect(await invite(admin.who, { ...input, id: uuidv7() })).toEqual({
      result: "rejected",
      code: "phone_taken",
    });
  });

  it("refuses an id another company's row holds, revealing nothing", async () => {
    const a = await member(owner, w, "a", "admin");
    const b = await member(owner, w, "b", "admin");
    const id = uuidv7();
    await invite(a.who, { id, phone: testPhone(), name: "Theirs" });
    expect(await invite(b.who, { id, phone: testPhone(), name: "Mine" })).toEqual({
      result: "rejected",
      code: "id_conflict",
    });
  });
});
