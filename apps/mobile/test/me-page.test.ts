// Me (src/app/(tabs)/me.tsx) from its first draw to its answers, with no phone beneath it
// (drawn.ts): every row stands in its place before its answer, in the words that give it its
// height; what became of Save goes with the name's next letter; and a sign-in that has ended
// is said once. What the rows are is me.test.ts's.
import type * as React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const phone = vi.hoisted(() => ({
  me: { id: "dana", name: "Dana Ortiz", role: "admin" } as {
    id: string;
    name: string;
    role: "admin" | "worker";
  },
  session: { kind: "dev", email: "office@demo.invalid" } as object,
  refused: false,
  // Entries that wait to be sent.
  waiting: 0,
  // What the phone answers of its lock (biometric-rules.ts, Unavailable).
  lock: "no_local_credential" as string | null,
  get: (): Promise<unknown> => Promise.resolve(null),
  update: (): Promise<unknown> => Promise.resolve(null),
}));

vi.mock("react", async (importOriginal) => ({
  ...(await importOriginal<typeof React>()),
  ...(await import("./drawn")).hooks,
}));
vi.mock("react-native", () => ({
  AppState: { addEventListener: () => ({ remove: () => undefined }) },
  Keyboard: { dismiss: () => undefined },
  KeyboardAvoidingView: "KeyboardAvoidingView",
  Platform: { OS: "ios" },
  StyleSheet: { create: (styles: unknown) => styles, absoluteFill: {} },
  Switch: "Switch",
  View: "View",
}));
vi.mock("expo-router", async () => {
  const { useEffect } = (await import("./drawn")).hooks;
  return {
    useFocusEffect: (run: () => void) => useEffect(run, [run]),
    useRouter: () => ({ push: () => undefined }),
  };
});
vi.mock("../src/admin/kept-provider", () => ({
  useKept: () => ({ value: null, at: null }),
  useWrote: () => () => Promise.resolve(),
}));
vi.mock("../src/api", () => ({
  createApi: () => ({
    me: { get: { query: () => phone.get() }, update: { mutate: () => phone.update() } },
  }),
}));
vi.mock("../src/arrival", () => ({
  useArrival: () => ({ status: { shown: false }, refresh: () => undefined }),
}));
const BIOMETRICS = vi.hoisted(() => ({
  name: "faceId",
  availability: () => Promise.resolve(phone.lock),
}));
vi.mock("../src/biometrics", async () => ({
  ...(await vi.importActual<object>("../src/key-store")),
  useBiometrics: () => BIOMETRICS,
}));
vi.mock("../src/config", () => ({ apiUrl: "http://localhost", BUILD: 1 }));
vi.mock("../src/feedback", () => ({ announce: () => undefined, felt: () => undefined }));
vi.mock("../src/i18n", async () => {
  const { en } = await import("../src/i18n/en");
  return {
    useSpeech: () => "en-US",
    useStrings: () => ({ t: en, language: "en", setLanguage: () => undefined }),
  };
});
vi.mock("../src/layout", () => ({
  useLayout: () => ({ text: "default", beside: () => true }),
}));
vi.mock("../src/location", () => ({ showsLocationRow: () => Promise.resolve(false) }));
vi.mock("../src/reminders", () => ({ useReminders: () => ({ refused: false }) }));
vi.mock("../src/report", () => ({ reportsOnPurpose: false }));
vi.mock("../src/session", () => ({
  headersFor: () => ({}),
  providerAddresses: () => null,
  useSession: () => ({ session: phone.session, signOut: () => Promise.resolve() }),
}));
vi.mock("../src/store/device", () => ({
  deviceStore: { read: () => Promise.resolve(null), write: () => Promise.resolve() },
}));
const heard = vi.hoisted(
  () =>
    <T>(answer: Promise<T>) =>
      answer,
);
vi.mock("../src/sync/provider", () => ({
  useSync: () => ({
    snapshot: {
      data: { me: phone.me, company: { timezone: "UTC" }, locationStamps: true },
    },
    records: Array.from({ length: phone.waiting }, () => ({ standing: "pending" })),
    refused: phone.refused,
    heard,
    sync: () => Promise.resolve(),
  }),
}));
vi.mock("../src/ui/add-email", () => ({ AddEmail: "AddEmail" }));
vi.mock("../src/ui/band", () => ({ Band: "Band", Fact: "Fact" }));
vi.mock("../src/ui/controls", () => ({
  Button: "Button",
  Labelled: "Labelled",
  Page: "Page",
  Pair: "Pair",
  Screen: "Screen",
  text: {},
}));
vi.mock("../src/ui/field", () => ({ Field: "Field" }));
vi.mock("../src/ui/kept-offline", () => ({ KeptOffline: "KeptOffline" }));
vi.mock("../src/ui/notice", () => ({ Notice: "Notice" }));
vi.mock("../src/ui/rows", () => ({ Card: "Card", Chevron: "Chevron", Row: "Row" }));
vi.mock("../src/ui/sign-in-again", () => ({ SignInAgain: "SignInAgain" }));
vi.mock("../src/ui/still", () => ({ StillRow: "StillRow" }));
vi.mock("../src/ui/sync-chip", () => ({ SyncChip: "SyncChip" }));
vi.mock("../src/ui/text", () => ({ Text: "Text" }));

import Me from "../src/app/(tabs)/me";
import { NBSP } from "../src/format";
import { en } from "../src/i18n/en";
import { drawn, type Part } from "./drawn";

const DANA = {
  name: "Dana Ortiz",
  phone: null,
  role: "admin",
  email: "office@demo.invalid",
  signInPhone: null,
};
const LUIS = {
  name: "Luis Herrera",
  phone: null,
  role: "worker",
  email: "luis.herrera@demo.invalid",
  signInPhone: "+14015550177",
};
const asLuis = () => {
  phone.me = { id: "luis", name: LUIS.name, role: "worker" };
  phone.session = { kind: "dev", email: LUIS.email };
  phone.get = () => Promise.resolve(LUIS);
};

type Page = ReturnType<typeof drawn>;
const within = (part: Part, box: (over: Part) => boolean) => part.over.some(box);
const unseen = (part: Part) =>
  within(
    part,
    (over) => over.props["aria-hidden"] === true && over.props.style.opacity === 0,
  );
// The rows of the card, from the first: the words each stands in, and whether it is seen.
const rows = (page: Page) =>
  page
    .parts()
    .filter((row) => row.type === "Row")
    .map((row) => ({
      id: row.props.testID as string | undefined,
      seen: !unseen(row),
      words: page
        .parts()
        .filter(
          (part) =>
            part.type === "Text" && within(part, (over) => over.props === row.props),
        )
        .map((part) => part.props.children as string),
    }));
const bars = (page: Page) =>
  page.parts().filter((part) => part.type === "StillRow").length;

beforeEach(() => {
  phone.me = { id: "dana", name: "Dana Ortiz", role: "admin" };
  phone.session = { kind: "dev", email: "office@demo.invalid" };
  phone.refused = false;
  phone.waiting = 0;
  phone.lock = "no_local_credential";
  phone.get = () => Promise.resolve(DANA);
  phone.update = () => Promise.resolve(DANA);
});

describe("the rows of how a person signs in", () => {
  it("stand in their places from the first draw, unseen, for an admin", async () => {
    const page = drawn(Me, {});
    const first = rows(page);
    expect(first.map(({ id, seen }) => [id, seen])).toEqual([
      [undefined, false],
      [undefined, false],
    ]);
    expect(bars(page)).toBe(2);
    await page.settle();
    const last = rows(page);
    expect(last.map(({ id, seen }) => [id, seen])).toEqual([
      ["me-sign-in-email", true],
      ["biometric-me-off", true],
    ]);
    expect(bars(page)).toBe(0);
    // The same words in both, its lines of help too: the same height, whatever the text size.
    expect(first.map(({ words }) => words)).toEqual(last.map(({ words }) => words));
    expect(last[0]!.words).toHaveLength(3);
  });

  it("stand so for a worker, with the line under them", async () => {
    asLuis();
    const page = drawn(Me, {});
    expect(rows(page).map(({ words }) => words[0])).toEqual([
      en.me.number,
      en.me.email,
      en.biometric.meLabel(en.biometric.names.faceId),
    ]);
    const line = () =>
      page.parts().find((part) => part.props.children === en.me.byOffice)!;
    expect(line().props["aria-hidden"]).toBe(true);
    await page.settle();
    expect(rows(page).map(({ id }) => id)).toEqual([
      "me-sign-in-phone",
      "me-sign-in-email",
      "biometric-me-off",
    ]);
    expect(line().props["aria-hidden"]).toBe(false);
  });

  it("lose the phone's lock at once where the phone has none, and the rest stays awaited", async () => {
    phone.lock = "biometric_authentication_unavailable";
    phone.get = () => new Promise(() => undefined);
    const page = drawn(Me, {});
    expect(rows(page)).toHaveLength(2);
    await page.settle();
    expect(rows(page).map(({ seen }) => seen)).toEqual([false]);
    expect(bars(page)).toBe(1);
  });

  it("keep the lock's place while the phone cannot say, as long as the rest is awaited", async () => {
    // The provider has not started, and the server is asked only once it has.
    phone.lock = "environment_unavailable";
    let answer!: (contact: unknown) => void;
    phone.get = () => new Promise((told) => (answer = told));
    const page = drawn(Me, {});
    await page.settle();
    expect(rows(page).map(({ seen }) => seen)).toEqual([false, false]);
    // It could not be asked at all: no bar stands there for good.
    answer(DANA);
    await page.settle();
    expect(rows(page).map(({ id }) => id)).toEqual(["me-sign-in-email"]);
    expect(bars(page)).toBe(0);
  });
});

describe("Save on Me", () => {
  // What stands on the line under the name: nothing yet, or what became of it.
  const line = (page: Page) =>
    page
      .parts()
      .filter(({ props }) =>
        [NBSP, en.me.saved, en.me.saveFailed].includes(props.children),
      )
      .map(({ props }) => props.children as string);
  const type = async (page: Page, name: string) => {
    page.part("me-name").props.onChangeText(name);
    await page.settle();
  };

  it("says that it is saving, then what became of it, until the name's next letter", async () => {
    const page = drawn(Me, {});
    await page.settle();
    expect(line(page)).toEqual([NBSP]);
    await type(page, "Dana Ortiz V");
    let answer!: (saved: unknown) => void;
    phone.update = () => new Promise((told) => (answer = told));
    page.part("me-save").props.onPress();
    await page.settle();
    expect(page.part("me-save").props).toMatchObject({ busy: true, atWork: en.saving });
    expect(line(page)).toEqual([NBSP]);
    answer({ ...DANA, name: "Dana Ortiz V" });
    await page.settle();
    expect(page.part("me-save").props.busy).toBe(false);
    expect(page.has("me-saved")).toBe(true);
    expect(line(page)).toEqual([en.me.saved]);
    await type(page, "Dana Ortiz Ve");
    expect(line(page)).toEqual([NBSP]);
  });

  it("takes a failure back the same way", async () => {
    const page = drawn(Me, {});
    await page.settle();
    phone.update = () => Promise.reject(new Error("no answer"));
    page.part("me-save").props.onPress();
    await page.settle();
    expect(line(page)).toEqual([en.me.saveFailed]);
    await type(page, "D");
    expect(line(page)).toEqual([NBSP]);
  });
});

describe("a worker's sign-in that has ended", () => {
  const ended = async (waiting: number) => {
    asLuis();
    phone.refused = true;
    phone.waiting = waiting;
    phone.get = () => Promise.reject(new Error("refused"));
    const page = drawn(Me, {});
    await page.settle();
    expect(page.has("me-sign-in-again")).toBe(true);
    return page;
  };

  it("speaks of no entries where none wait", async () => {
    const page = await ended(0);
    const said = page.part("me-sign-in-ended").props.children as string;
    expect(said).toBe(en.today.nothingLoaded.signIn);
    expect(said).not.toMatch(/entr(y|ies)/);
    expect(page.has("sign-out-unsent")).toBe(false);
  });

  it("says once that those that wait are kept", async () => {
    const page = await ended(2);
    expect(page.part("me-sign-in-ended").props.children).toBe(en.sync.signInAgain);
    expect(page.has("sign-out-unsent")).toBe(false);
  });

  it("leaves it to the words over Sign out while the sign-in stands", async () => {
    asLuis();
    phone.waiting = 2;
    const page = drawn(Me, {});
    await page.settle();
    expect(page.has("me-sign-in-ended")).toBe(false);
    expect(page.part("sign-out-unsent").props.children).toBe(en.me.unsentKept(2));
  });
});
