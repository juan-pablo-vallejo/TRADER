// What the screens ask of Clerk's key as the app opens (src/biometrics.ts): before Clerk has
// loaded it cannot say, and a screen that asked then asks again once it has.
import { createElement, useState } from "react";
// @ts-expect-error -- the app draws nothing with react-dom, so its types are not installed
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";

const clerk = vi.hoisted(() => ({
  loaded: false,
  asked: 0,
  credentials: {
    getAvailability: () => {
      clerk.asked += 1;
      return Promise.resolve({ unavailableReason: null });
    },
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

it("cannot tell before Clerk has loaded, and is a new answer to ask for once it has", async () => {
  const seen: ReturnType<typeof useBiometrics>[] = [];
  function Screen() {
    const [drawn, setDrawn] = useState(0);
    clerk.loaded = drawn > 1;
    seen.push(useBiometrics());
    if (drawn < 3) setDrawn(drawn + 1);
    return null;
  }
  renderToStaticMarkup(createElement(Screen));
  const [before, still, loaded, after] = seen;
  // The screens' effects hang on this object: it changes once, as Clerk loads.
  expect(still).toBe(before);
  expect(loaded).not.toBe(before);
  expect(after).toBe(loaded);
  expect(await before!.availability()).toBe("environment_unavailable");
  expect(clerk.asked).toBe(0);
  expect(await loaded!.availability()).toBeNull();
});
