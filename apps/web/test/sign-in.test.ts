// The office sign-in route exists only where Clerk is this server's identity. Under
// the development identity it is the not-found screen, as /dev-signin is everywhere else
// (clerk-identity.test.ts): a server offers one way in, never both. The page's other two
// states draw JSX, which this suite does not render; they are checked in the browser.
// And the address the form keeps in the browser to offer the next time (last-address.ts).
import { afterEach, describe, expect, it, vi } from "vitest";

import { endingOf, keptFrom, keptOf } from "../src/app/(auth)/sign-in/last-address";
import SignInPage from "../src/app/(auth)/sign-in/page";

afterEach(() => {
  vi.unstubAllEnvs();
});

// What Next's notFound() throws; the framework turns it into the 404 screen.
const NOT_FOUND = /NEXT_HTTP_ERROR_FALLBACK;404/;

describe("/sign-in", () => {
  it("is not found under the development identity", async () => {
    vi.stubEnv("TRADER_DEV_IDENTITY", "enabled");
    await expect(SignInPage({ searchParams: Promise.resolve({}) })).rejects.toThrow(
      NOT_FOUND,
    );
  });
});

describe("the address this browser keeps", () => {
  it("is read back as the number or the email it was", () => {
    const phone = { kind: "phone", phone: "+14015550100" } as const;
    const email = { kind: "email", email: "ana@gmail.com" } as const;
    expect(keptFrom(keptOf(phone))).toEqual(phone);
    expect(keptFrom(keptOf(email))).toEqual(email);
  });

  it("is nothing when none was kept or what is there is neither", () => {
    expect(keptFrom(null)).toBeNull();
    expect(keptFrom("")).toBeNull();
    expect(keptFrom("{}")).toBeNull();
  });

  it("is shown by its ending alone: a number's last four digits, an email's domain", () => {
    expect(endingOf({ kind: "phone", phone: "+14015550100" })).toBe("0100");
    expect(endingOf({ kind: "email", email: "ana@gmail.com" })).toBe("@gmail.com");
  });
});
