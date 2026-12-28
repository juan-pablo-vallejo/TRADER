// The phone's sign-in steps (sign-in-steps.ts) against a provider that records what it was
// asked, in order, and answers what each test says.
import { describe, expect, it } from "vitest";

import {
  demoDoor,
  FIELD,
  fieldAtFault,
  keepsKeyboard,
  keptFrom,
  keptOf,
  LONG_AGO,
  mainWay,
  redButton,
  resend,
  secondsLeft,
  sendCode,
  socialSignIn,
  takesPress,
  verifyCode,
  type SocialAnswer,
  type Answer,
  type Form,
  type Note,
  type Provider,
} from "../src/sign-in-steps";
import { time } from "../src/theme";

const OK: Answer = { ok: true };
const no = (code: string | undefined): Answer => ({ ok: false, code });

function provider(
  answers: Partial<Record<"send" | "verify" | "redeem", Answer>> & {
    social?: SocialAnswer;
  } = {},
) {
  const asked: string[] = [];
  const p: Provider = {
    forgetStale: async () => {
      asked.push("forgetStale");
    },
    sendCode: async (to) => {
      asked.push(`send ${to.kind === "phone" ? to.phone : to.email}`);
      return answers.send ?? OK;
    },
    verifyCode: async (_to, code) => {
      asked.push(`verify ${code}`);
      return answers.verify ?? OK;
    },
    redeem: async () => {
      asked.push("redeem");
      return answers.redeem ?? OK;
    },
    finish: async () => ({ kind: "clerk" }),
    social: async (kind) => {
      asked.push(`social ${kind}`);
      return answers.social ?? { ok: true, session: { kind: "clerk" } };
    },
  };
  return { p, asked };
}

const T0 = 1_800_000_000_000;
const AT_CODE: Extract<Form, { at: "code" }> = {
  at: "code",
  to: { kind: "phone", phone: "+14015550108" },
  sentAt: T0,
};

describe("the field", () => {
  it("takes a number or an email to the code step, a stale session ended first", async () => {
    for (const [typed, sent] of [
      ["(401) 555-0108", "send +14015550108"],
      [" Sam.Carter@Demo.Invalid ", "send sam.carter@demo.invalid"],
    ] as const) {
      const { p, asked } = provider();
      const step = await sendCode(p, typed, T0);
      expect(step.note).toBeNull();
      expect(step.form.at).toBe("code");
      expect(asked).toEqual(["forgetStale", sent]);
    }
  });

  it("says a typing mistake without asking the provider anything", async () => {
    for (const typed of ["", "555 0108", "sam@", "401 155 0108"]) {
      const { p, asked } = provider();
      expect(await sendCode(p, typed, T0)).toEqual({ form: FIELD, note: "bad_address" });
      expect(asked).toEqual([]);
    }
  });

  it("gives a number and an email no company has added the same one answer", async () => {
    const notes = [];
    for (const typed of ["401 555 0199", "nobody@example.com"]) {
      for (const code of ["form_identifier_not_found", "strategy_for_user_invalid"]) {
        const { p } = provider({ send: no(code) });
        const step = await sendCode(p, typed, T0);
        expect(step.form).toEqual(FIELD);
        notes.push(step.note);
      }
    }
    expect(new Set(notes)).toEqual(new Set(["unknown"]));
  });

  it("reads a request that never arrived, and a code Clerk has no name for, as failed", async () => {
    for (const code of [undefined, "something_new"]) {
      const { p } = provider({ send: no(code) });
      expect((await sendCode(p, "4015550108", T0)).note).toBe("failed");
    }
  });
});

describe("the code", () => {
  it("waits for every digit, then sends it", async () => {
    const { p, asked } = provider();
    expect(await verifyCode(p, AT_CODE, "12345")).toBe("incomplete");
    expect(asked).toEqual([]);
    expect(await verifyCode(p, AT_CODE, "123 456")).toBe("complete");
    expect(asked).toEqual(["verify 123456"]);
  });

  it("tells a wrong code from an expired one, and stays on the code step", async () => {
    for (const [code, note] of [
      ["form_code_incorrect", "wrong_code"],
      ["verification_expired", "expired_code"],
      ["verification_failed", "too_many"],
      ["user_locked", "locked"],
    ] as const) {
      const { p } = provider({ verify: no(code) });
      expect(await verifyCode(p, AT_CODE, "123456")).toEqual({ form: AT_CODE, note });
    }
  });
});

describe("another code", () => {
  it("is not asked for in the first half minute, and counts down to it", async () => {
    const { p, asked } = provider();
    expect(secondsLeft(T0, T0)).toBe(30);
    expect(secondsLeft(T0, T0 + 29_001)).toBe(1);
    expect(secondsLeft(T0, T0 + 30_000)).toBe(0);
    expect(await resend(p, AT_CODE, T0 + 29_000)).toEqual({ form: AT_CODE, note: null });
    expect(asked).toEqual([]);
  });

  it("is sent after it, and the half minute starts again", async () => {
    const { p, asked } = provider();
    const later = T0 + 31_000;
    expect(await resend(p, AT_CODE, later)).toEqual({
      form: { ...AT_CODE, sentAt: later },
      note: null,
      said: "new_code",
    });
    expect(asked).toEqual(["send +14015550108"]);
  });
});

describe("the Demo door", () => {
  const door = (ticket: string | null) => async () =>
    ticket === null ? null : { ticket };

  it("redeems the door's ticket, a stale session ended first", async () => {
    const { p, asked } = provider();
    expect(await demoDoor(p, door("t1"), "401 555 0108", "the-code")).toBe("complete");
    expect(asked).toEqual(["forgetStale", "redeem"]);
  });

  it("says one thing for a number and code the door refused, and asks nothing more", async () => {
    const { p, asked } = provider();
    expect(await demoDoor(p, door(null), "401 555 0108", "wrong")).toEqual({
      form: { at: "demo" },
      note: "bad_demo",
    });
    expect(asked).toEqual([]);
  });

  it("reads the number first, and a ticket Clerk would not take as failed", async () => {
    const { p } = provider({ redeem: no("ticket_invalid") });
    expect((await demoDoor(p, door("t1"), "555", "c")) as unknown).toEqual({
      form: { at: "demo" },
      note: "bad_address",
    });
    expect(await demoDoor(p, door("t1"), "401 555 0108", "c")).toEqual({
      form: { at: "demo" },
      note: "failed",
    });
  });
});

describe("Google and Apple", () => {
  it("make a session, a stale one ended first", async () => {
    const { p, asked } = provider();
    expect(await socialSignIn(p, "google", "")).toEqual({ session: { kind: "clerk" } });
    expect(asked).toEqual(["forgetStale", "social google"]);
  });

  it("tell an account no login holds to ask the office, and say nothing of a closed sheet", async () => {
    for (const code of ["external_account_not_found", "not_allowed_access", "sign_up"]) {
      const { p } = provider({ social: { ok: false, code, cancelled: false } });
      expect(await socialSignIn(p, "google", "")).toEqual({
        form: FIELD,
        note: "unknown",
      });
      // Apple's own note: its email may be hidden, and the person can change that.
      expect(await socialSignIn(p, "apple", "")).toEqual({
        form: FIELD,
        note: "apple_unknown",
      });
    }
    const closed = provider({ social: { ok: false, code: "cancel", cancelled: true } });
    expect(await socialSignIn(closed.p, "google", "")).toEqual({
      form: FIELD,
      note: null,
    });
    const lost = provider({ social: { ok: false, code: undefined, cancelled: false } });
    expect(await socialSignIn(lost.p, "google", "")).toEqual({
      form: FIELD,
      note: "failed",
    });
  });
});

describe("a press on a step", () => {
  it("waits a full second on the code page, past an impatient second press", () => {
    expect(time.settleLate).toBe(1000);
    for (const after of [0, 120, 390, 720, 999])
      expect([after, takesPress("code", T0, T0 + after)]).toEqual([after, false]);
    expect(takesPress("code", T0, T0 + 1000)).toBe(true);
  });

  it("waits half a second on the others, and never on the one the app opened on", () => {
    for (const at of ["field", "demo"] as const) {
      expect(takesPress(at, T0, T0 + 499)).toBe(false);
      expect(takesPress(at, T0, T0 + 500)).toBe(true);
    }
    expect(takesPress("field", LONG_AGO, T0)).toBe(true);
  });

  it("is not held by a clock set back", () => {
    expect(takesPress("code", T0, T0 - 60_000)).toBe(true);
  });
});

describe("the keyboard after a refusal", () => {
  it("stays for a wrong code, so the next one is typed at once", () => {
    expect(keepsKeyboard("wrong_code")).toBe(true);
    expect(keepsKeyboard("bad_address")).toBe(true);
  });

  it("goes where typing again cannot help, so what can is in view", () => {
    for (const note of ["expired_code", "too_many", "locked"] as const) {
      expect([note, keepsKeyboard(note)]).toEqual([note, false]);
    }
  });
});

describe("the address kept on the phone", () => {
  it("is what the code sign-in was for, and is read back as the same number or email", () => {
    const phone = { kind: "phone", phone: "+14015550101" } as const;
    const email = { kind: "email", email: "ana@example.com" } as const;
    expect(keptFrom(keptOf(phone))).toEqual(phone);
    expect(keptFrom(keptOf(email))).toEqual(email);
  });

  it("is nothing when none was kept, or what was kept is neither", () => {
    expect(keptFrom(null)).toBeNull();
    expect(keptFrom("")).toBeNull();
    expect(keptFrom("not an address")).toBeNull();
  });
});

describe("the screen's main button", () => {
  it("is the phone's own lock where it holds a key, else the code", () => {
    expect(mainWay(true)).toBe("key");
    expect(mainWay(false)).toBe("code");
  });
});

// Every refusal there is: a new one has to be answered here too.
const NOTES = Object.keys({
  unknown: 0,
  apple_unknown: 0,
  key_gone: 0,
  wrong_code: 0,
  expired_code: 0,
  too_many: 0,
  locked: 0,
  failed: 0,
  bad_address: 0,
  bad_demo: 0,
} satisfies Record<Note, 0>) as Note[];

describe("the one red button", () => {
  const red = (form: Form, at: Partial<Parameters<typeof redButton>[1]> = {}) =>
    redButton(form, { keyReady: false, note: null, typing: false, ...at });

  it("is the phone's lock on the first step where it holds a key, else the code's", () => {
    for (const note of [null, ...NOTES]) {
      expect([note, red(FIELD, { keyReady: true, note })]).toEqual([note, "key"]);
      expect([note, red(FIELD, { note })]).toEqual([note, "send"]);
    }
  });

  it("is Sign in on the code page, but Send another code once the code has expired", () => {
    for (const note of [null, ...NOTES])
      expect([note, red(AT_CODE, { note })]).toEqual([
        note,
        note === "expired_code" ? "resend" : "verify",
      ]);
  });

  it("is Sign in again as the field is touched, whatever was refused", () => {
    for (const note of [null, ...NOTES])
      expect([note, red(AT_CODE, { note, typing: true })]).toEqual([note, "verify"]);
  });

  it("is the Demo door's own on its step", () => {
    for (const note of [null, ...NOTES])
      expect([note, red({ at: "demo" }, { note, keyReady: true })]).toEqual([
        note,
        "demo",
      ]);
  });
});

describe("a refused field's edge", () => {
  it("says what is wrong in it, and nothing of what no typing put right", () => {
    expect(NOTES.filter((note) => fieldAtFault(note, "typed"))).toEqual([
      "unknown",
      "wrong_code",
      "expired_code",
      "bad_address",
      "bad_demo",
    ]);
    expect(fieldAtFault(null, "typed")).toBe(false);
  });

  it("stays quiet on an empty field when Google's account is the unknown one", () => {
    expect(fieldAtFault("unknown", " ")).toBe(false);
    // Sent with nothing typed, the field is what is wrong.
    expect(fieldAtFault("bad_address", "")).toBe(true);
  });
});

describe("another code, said", () => {
  it("says a new code went out once it has, and nothing while it waits or is refused", async () => {
    const form: Form = {
      at: "code",
      to: { kind: "phone", phone: "+14015550101" },
      sentAt: 0,
    };
    expect((await resend(provider().p, form, 31_000)).said).toBe("new_code");
    expect((await resend(provider().p, form, 5_000)).said).toBeUndefined();
    expect(
      (await resend(provider({ send: no("too_many_requests") }).p, form, 31_000)).said,
    ).toBeUndefined();
  });
});
