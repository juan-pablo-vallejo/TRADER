// What the screens ask of Clerk's key (src/biometrics.ts): before Clerk has loaded it cannot
// say, and a screen that asked then asks again once it has; and what a sign-in by the key
// that did not go through says of the key.
import { createElement, useState } from "react";
// @ts-expect-error -- the app draws nothing with react-dom, so its types are not installed
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";

const clerk = vi.hoisted(() => ({
  loaded: false,
  asked: 0,
  thrown: null as unknown,
  credentials: {
    getAvailability: () => {
      clerk.asked += 1;
      return Promise.resolve({ unavailableReason: null });
    },
    signIn: () => Promise.reject(clerk.thrown),
  },
}));
vi.mock("@clerk/expo", () => ({ useAuth: () => ({ isLoaded: clerk.loaded }) }));
// The same object before and after: Clerk's own keeps its identity as it loads.
vi.mock("@clerk/expo/biometrics", () => ({
  useBiometricCredentials: () => clerk.credentials,
}));
vi.mock("expo-local-authentication", () => ({}));
vi.mock("react-native", () => ({ Platform: { OS: "ios" } }));
vi.mock("../src/config", () => ({ clerkKey: "pk_test" }));
vi.mock("../src/store/device", () => ({ deviceStore: {} }));

import { useBiometrics } from "../src/biometrics";

// A screen drawn twice before Clerk has loaded and twice after, and what it was handed.
function drawn(): ReturnType<typeof useBiometrics>[] {
  const seen: ReturnType<typeof useBiometrics>[] = [];
  function Screen() {
    const [times, setTimes] = useState(0);
    clerk.loaded = times > 1;
    seen.push(useBiometrics());
    if (times < 3) setTimes(times + 1);
    return null;
  }
  renderToStaticMarkup(createElement(Screen));
  return seen;
}

it("cannot tell before Clerk has loaded, and is a new answer to ask for once it has", async () => {
  const [before, still, loaded, after] = drawn();
  // The screens' effects hang on this object: it changes once, as Clerk loads.
  expect(still).toBe(before);
  expect(loaded).not.toBe(before);
  expect(after).toBe(loaded);
  expect(await before!.availability()).toBe("environment_unavailable");
  expect(clerk.asked).toBe(0);
  expect(await loaded!.availability()).toBeNull();
});

it("tells a key Clerk refused from a call it did not answer, and from its limits", async () => {
  // As Clerk's library throws one: its own error, with the server's answer as its cause.
  const answered = (status: number, code: string) =>
    Object.assign(new Error("refused"), {
      code,
      cause: Object.assign(new Error("refused"), { status, errors: [{ code }] }),
    });
  const [, , loaded] = drawn();
  const said = async (thrown: unknown) => {
    clerk.thrown = thrown;
    return loaded!.signIn();
  };
  for (const [status, code] of [
    [404, "form_resource_not_found"],
    [422, "a code not listed here"],
  ] as const)
    expect(await said(answered(status, code))).toMatchObject({ refused: true });
  // Nothing of the key: its limit on tries, a person it has locked out, its own failure, and
  // no answer.
  for (const [thrown, note] of [
    [answered(429, "too_many_requests"), "too_many"],
    [answered(403, "user_locked"), "locked"],
    [answered(500, "internal_clerk_error"), "failed"],
    [Object.assign(new Error("offline"), { code: "network_error" }), "failed"],
    [
      Object.assign(new Error("none"), {
        code: "E_TRUSTED_DEVICE_SIGN_IN_FAILED",
        cause: new TypeError("Network request failed"),
      }),
      "failed",
    ],
  ] as const)
    expect(await said(thrown)).toEqual({
      ok: false,
      cancelled: false,
      refused: false,
      note,
    });
  const closed = Object.assign(new Error("closed"), {
    code: "biometric_authentication_canceled",
  });
  expect(await said(closed)).toMatchObject({ cancelled: true, refused: false });
});
