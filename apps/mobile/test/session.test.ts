// What the identity provider can say of whoever is signed in there before the server has
// answered (src/session.tsx, providerAddresses), over a stand-in for it: Me keeps the room of
// these addresses (src/me.ts, awaitedRows).
import { expect, it, vi } from "vitest";

const clerk = vi.hoisted(() => ({
  key: "a key" as string | null,
  user: null as unknown,
}));
vi.mock("@clerk/expo", () => ({ getClerkInstance: () => clerk }));
vi.mock("../src/arrival-task", () => ({}));
vi.mock("../src/config", () => ({
  get clerkKey() {
    return clerk.key;
  },
  devIdentity: false,
}));
vi.mock("../src/report", () => ({}));
vi.mock("../src/store/device", () => ({ deviceStore: {} }));

import { providerAddresses } from "../src/session";

const email = { emailAddress: "luis.herrera@demo.invalid" };
const number = { phoneNumber: "+14015550177" };

it("is each address the person signs in with, and null for the one they have not", () => {
  clerk.user = { primaryEmailAddress: email, primaryPhoneNumber: number };
  expect(providerAddresses()).toEqual({
    email: "luis.herrera@demo.invalid",
    signInPhone: "+14015550177",
  });
  clerk.user = { primaryEmailAddress: null, primaryPhoneNumber: number };
  expect(providerAddresses()).toEqual({ email: null, signInPhone: "+14015550177" });
});

it("is nothing while the provider has not started, for nobody, and in a build without one", () => {
  for (const nobody of [undefined, null]) {
    clerk.user = nobody;
    expect(providerAddresses()).toBeNull();
  }
  clerk.user = { primaryEmailAddress: email, primaryPhoneNumber: number };
  clerk.key = null;
  expect(providerAddresses()).toBeNull();
});
