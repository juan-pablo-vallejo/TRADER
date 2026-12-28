// The sign-in screen (src/ui/phone-sign-in.tsx) as a finger finds it, drawn with no phone
// beneath it (drawn.ts), over a provider that takes 123456: what a second press does on a step
// that came up under the finger, what says that it is at work and until when, and what is
// brought into view. The steps themselves are sign-in-steps.test.ts's.
import type * as React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const phone = vi.hoisted(() => ({
  text: "default" as "default" | "large" | "huge",
  // What the office answers whoever has a session; a refusal is thrown.
  who: (): Promise<{ id: string }> => Promise.resolve({ id: "luis" }),
  toTop: vi.fn(),
  // What the scroller was told to keep in view: at least, and where there is room.
  views: [] as unknown[],
  gone: vi.fn(),
  kv: new Map<string, string>(),
}));

vi.mock("react", async (importOriginal) => ({
  ...(await importOriginal<typeof React>()),
  ...(await import("./drawn")).hooks,
}));
vi.mock("react-native", () => ({
  Image: "Image",
  Keyboard: { dismiss: () => undefined },
  KeyboardAvoidingView: "KeyboardAvoidingView",
  Platform: { OS: "ios" },
  ScrollView: "ScrollView",
  StyleSheet: { create: (styles: unknown) => styles },
  View: "View",
}));
vi.mock("react-native-safe-area-context", () => ({
  SafeAreaView: "SafeAreaView",
  useSafeAreaInsets: () => ({ top: 0 }),
}));
vi.mock("@expo/vector-icons", () => ({ Ionicons: "Ionicons" }));
vi.mock("expo-apple-authentication", () => ({
  AppleAuthenticationButton: "AppleAuthenticationButton",
  AppleAuthenticationButtonStyle: {},
  AppleAuthenticationButtonType: {},
}));
vi.mock("expo-router", () => ({ useRouter: () => ({ replace: phone.gone }) }));
vi.mock("expo-status-bar", () => ({ StatusBar: "StatusBar" }));
vi.mock("../src/api", () => ({
  createApi: () => ({
    me: { get: { query: () => phone.who() } },
    demo: { signIn: { mutate: () => Promise.resolve({ result: "refused" }) } },
  }),
}));
const BIOMETRICS = vi.hoisted(() => ({
  name: "faceId",
  availability: () => Promise.resolve("unsupported_platform"),
}));
vi.mock("../src/biometrics", async () => ({
  ...(await vi.importActual<object>("../src/key-store")),
  useBiometrics: () => BIOMETRICS,
}));
vi.mock("../src/feedback", () => ({ announce: () => undefined, felt: () => undefined }));
vi.mock("../src/i18n", async () => {
  const { en } = await import("../src/i18n/en");
  return {
    useSpeech: () => "en-US",
    useStrings: () => ({ t: en, language: "en", setLanguage: () => undefined }),
  };
});
vi.mock("../src/layout", () => ({
  useLayout: () => ({ text: phone.text, low: false, mark: 0 }),
}));
vi.mock("../src/session", () => ({
  headersFor: () => ({}),
  useSession: () => ({
    signIn: () => Promise.resolve(),
    left: () => Promise.resolve(),
  }),
}));
vi.mock("../src/store/device", () => ({
  deviceStore: {
    read: (key: string) => Promise.resolve(phone.kv.get(key) ?? null),
    write: (key: string, value: string | null) => {
      if (value === null) phone.kv.delete(key);
      else phone.kv.set(key, value);
      return Promise.resolve();
    },
  },
}));
vi.mock("../src/ui/controls", () => ({
  Button: "Button",
  Labelled: "Labelled",
  text: {},
}));
vi.mock("../src/ui/field", () => ({ Field: "Field", Whole: "Whole" }));
vi.mock("../src/ui/foot", () => ({ Foot: "Foot", useFootRoom: () => 0 }));
vi.mock("../src/ui/mark", () => ({ Mark: "Mark" }));
vi.mock("../src/ui/notice", () => ({ Notice: "Notice" }));
vi.mock("../src/ui/press", () => ({ Press: "Press" }));
vi.mock("../src/ui/scrolled", () => ({
  useEdges: () => ({ below: false, handlers: {}, at: { current: {} } }),
  useClearField: (_at: unknown, group: unknown, whole: unknown) => {
    phone.views = [group, whole];
    return { scroller: { current: null }, clear: () => undefined, toTop: phone.toTop };
  },
}));
vi.mock("../src/ui/text", () => ({ Text: "Text" }));
// Metro reads a picture that is asked for as a number; Node would read it as a program.
await vi.hoisted(async () => {
  const { createRequire } = await import("node:module");
  createRequire(import.meta.url).extensions[".png"] = (picture) => {
    picture.exports = 1;
  };
});

import { en } from "../src/i18n/en";
import { LAST_ADDRESS } from "../src/key-store";
import type { Provider } from "../src/sign-in-steps";
import { PhoneSignIn } from "../src/ui/phone-sign-in";
import { drawn } from "./drawn";

const s = en.signIn;
const KEPT = "luis.herrera@demo.invalid";
const sent = vi.fn();
const provider: Provider = {
  forgetStale: () => Promise.resolve(),
  sendCode: (to) => {
    sent(to);
    return Promise.resolve({ ok: true });
  },
  verifyCode: (_to, code) =>
    Promise.resolve(
      code === "123456" ? { ok: true } : { ok: false, code: "form_code_incorrect" },
    ),
  redeem: () => Promise.resolve({ ok: true }),
  finish: () => Promise.resolve({ kind: "clerk" }),
  social: () =>
    Promise.resolve({ ok: false, code: "external_account_not_found", cancelled: false }),
};

// The app opens on the screen.
async function opened() {
  const page = drawn(PhoneSignIn, { apiUrl: "http://localhost", provider });
  await page.settle();
  const press = async (testID: string) => {
    const { onPress, disabled } = page.part(testID).props;
    if (disabled !== true) onPress();
    await page.settle();
  };
  const type = async (testID: string, typed: string) => {
    page.part(testID).props.onChangeText(typed);
    await page.settle();
  };
  return { ...page, press, type };
}
// The same with an email typed and its code asked for: the code page has just come.
async function atCode() {
  const page = await opened();
  await page.type("sign-in-address", KEPT);
  await page.press("sign-in-send");
  expect(page.has("sign-in-code")).toBe(true);
  return page;
}
const pass = (ms: number) => vi.setSystemTime(Date.now() + ms);

beforeEach(() => {
  vi.useFakeTimers({ now: 1_800_000_000_000 });
  phone.text = "default";
  phone.who = () => Promise.resolve({ id: "luis" });
  phone.kv.clear();
  for (const seen of [phone.toTop, phone.gone, sent]) seen.mockClear();
});

describe("a second press on a step that came up under the finger", () => {
  it("leaves the code page where it is for a full second", async () => {
    const page = await atCode();
    // A double tap, an impatient second press, and one just short of the second.
    for (const later of [120, 270, 330, 279]) {
      pass(later);
      await page.press("sign-in-change");
      await page.press("sign-in-trouble");
      expect(page.has("sign-in-code")).toBe(true);
      expect(page.has("sign-in-trouble-help")).toBe(false);
    }
    pass(1);
    await page.press("sign-in-trouble");
    expect(page.has("sign-in-trouble-help")).toBe(true);
    await page.press("sign-in-change");
    expect(page.has("sign-in-address")).toBe(true);
  });

  it("sends nothing from the first step for half a second, once a link brought it back", async () => {
    phone.kv.set(LAST_ADDRESS, KEPT);
    const page = await opened();
    // The screen the app opens on takes a press at once.
    await page.press("sign-in-different");
    expect(page.has("sign-in-address")).toBe(true);
    await page.type("sign-in-address", KEPT);
    pass(499);
    await page.press("sign-in-send");
    expect(sent).not.toHaveBeenCalled();
    pass(1);
    await page.press("sign-in-send");
    expect(sent).toHaveBeenCalledOnce();
  });

  it("answers nothing on the demo's form for half a second", async () => {
    const page = await opened();
    await page.press("sign-in-demo");
    pass(499);
    await page.press("sign-in-demo-back");
    expect(page.has("sign-in-demo-phone")).toBe(true);
    pass(1);
    await page.press("sign-in-demo-back");
    expect(page.has("sign-in-demo-phone")).toBe(false);
  });
});

describe("the button at work", () => {
  it("is Google's while Google is asked, and its alone", async () => {
    const page = await opened();
    let answer!: () => void;
    const social = vi.spyOn(provider, "social").mockReturnValueOnce(
      new Promise((told) => {
        answer = () => told({ ok: false, code: undefined, cancelled: true });
      }),
    );
    await page.press("sign-in-google");
    expect(social).toHaveBeenCalledOnce();
    expect(page.part("sign-in-google").props).toMatchObject({
      busy: true,
      disabled: true,
    });
    expect(page.part("sign-in-send").props).toMatchObject({
      working: undefined,
      disabled: true,
    });
    answer();
    await page.settle();
    expect(page.part("sign-in-google").props).toMatchObject({
      busy: false,
      disabled: false,
    });
  });

  it("stays at work from the last digit until the page has gone", async () => {
    const page = await atCode();
    pass(500);
    await page.type("sign-in-code", "123456");
    expect(phone.gone).toHaveBeenCalledWith("/today");
    expect(page.part("sign-in-verify").props.working).toBe(s.checking);
    expect(phone.kv.get(LAST_ADDRESS)).toBe(KEPT);
  });

  it("is given back by a wrong code, and by an office that did not answer", async () => {
    const page = await atCode();
    pass(500);
    await page.type("sign-in-code", "111111");
    expect(page.part("sign-in-note").props.children).toBe(s.codeWrong);
    expect(page.part("sign-in-verify").props.working).toBeUndefined();
    phone.who = () => Promise.reject(new Error("no answer"));
    await page.type("sign-in-code", "123456");
    expect(phone.gone).not.toHaveBeenCalled();
    expect(page.part("sign-in-note").props.children).toBe(s.failed);
    expect(page.part("sign-in-verify").props.working).toBeUndefined();
  });
});

describe("a refusal", () => {
  it("goes at the first change of what it is about, its red edge with it", async () => {
    const page = await opened();
    const edge = () => page.part("sign-in-address").props.style.at(-1);
    await page.type("sign-in-address", "luis");
    await page.press("sign-in-send");
    expect(page.part("sign-in-note").props.children).toBe(s.badAddress);
    expect(edge()).toBeTruthy();
    await page.type("sign-in-address", "luis@");
    expect(page.has("sign-in-note")).toBe(false);
    expect(edge()).toBeFalsy();
  });

  it("goes from the demo's form with either of its two fields", async () => {
    const page = await opened();
    await page.press("sign-in-demo");
    pass(500);
    for (const field of ["sign-in-demo-phone", "sign-in-demo-code"]) {
      await page.type("sign-in-demo-phone", "(401) 555-0100");
      await page.type("sign-in-demo-code", "a code");
      await page.press("sign-in-demo-submit");
      expect(page.part("sign-in-note").props.children).toBe(s.badDemo);
      await page.type(field, "(401) 555-0109");
      expect(page.has("sign-in-note")).toBe(false);
    }
  });
});

describe("what is brought into view on the code page", () => {
  type Box = { ref?: unknown };
  const names = (page: Awaited<ReturnType<typeof opened>>, box: unknown): string[] => {
    expect(box).toBeDefined();
    return page
      .parts()
      .filter((part) => part.over.some((over) => (over.props as Box).ref === box))
      .map((part) => part.props.testID as string | undefined)
      .filter((testID) => testID !== undefined);
  };

  it("is the field with its button as it opens, and the links too once a code was refused", async () => {
    const page = await atCode();
    const [group, whole] = phone.views;
    expect(whole).toBeUndefined();
    expect(names(page, group)).toEqual(["sign-in-code", "sign-in-verify"]);
    expect(phone.toTop).not.toHaveBeenCalled();
    pass(500);
    await page.type("sign-in-code", "111111");
    expect(names(page, phone.views[1])).toEqual([
      "sign-in-code",
      "sign-in-note",
      "sign-in-verify",
      "sign-in-wait",
      "sign-in-change",
      "sign-in-trouble",
    ]);
    // The next digit begins again: what the page opened with is enough.
    await page.type("sign-in-code", "1");
    expect(phone.views[1]).toBeUndefined();
  });

  it("is a box that ends no sooner than its last link, which Android would cut short for a screen reader", async () => {
    const page = await atCode();
    pass(500);
    await page.type("sign-in-code", "111111");
    const { over } = page.part("sign-in-trouble");
    const box = over.findIndex((part) => (part.props as Box).ref === phone.views[1]);
    expect(box).toBeGreaterThan(-1);
    for (const part of over.slice(box + 1)) {
      const { marginBottom, marginVertical } = part.props.style as Record<string, number>;
      expect(marginBottom ?? marginVertical ?? 0).toBeGreaterThanOrEqual(0);
    }
  });

  it("is the label and the field from the page's top, at the largest text", async () => {
    phone.text = "huge";
    const page = await opened();
    await page.type("sign-in-address", KEPT);
    expect(phone.toTop).not.toHaveBeenCalled();
    await page.press("sign-in-send");
    expect(phone.toTop).toHaveBeenCalledOnce();
    const [group] = phone.views;
    expect(names(page, group)).toEqual(["sign-in-code"]);
    const label = page.parts().find((part) => part.props.children === s.code)!;
    expect(label.over.some((over) => (over.props as Box).ref === group)).toBe(true);
    // Its button is at the foot of the screen.
    expect(page.part("sign-in-verify").over.map((over) => over.type)).toContain("Foot");
  });
});
