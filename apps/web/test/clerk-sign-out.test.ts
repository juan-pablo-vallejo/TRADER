// Signing out in the office (clerk-sign-out.ts): what the browser holds was answered for the
// person signing out, and Back would draw it again. Clerk is stood in for; the real thing,
// Back included, is e2e/clerk.local.ts's.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it, vi } from "vitest";

import { signedOutOnPurpose, signOutOfOffice } from "../src/app/clerk-sign-out";
import { makeQueryClient } from "../src/app/query-client";

const kept = () => {
  const client = makeQueryClient();
  client.setQueryData(["me"], { name: "Dana Ortiz" });
  client.setQueryData(["invoices"], [{ customer: "Whitmore Residence" }]);
  return client;
};
const held = (client: ReturnType<typeof kept>) => client.getQueryCache().getAll().length;

// Clerk's object as the page has it, its script loaded unless `late`. Until the script has
// come, it says a sign-out is done and does it later.
function clerkWith(signOut: () => Promise<void>, late = false) {
  const told: (() => void)[] = [];
  return {
    loaded: !late,
    on(_event: "status", tell: () => void, { notify }: { notify: boolean }) {
      told.push(tell);
      if (notify) tell();
    },
    signOut: vi.fn(signOut),
    says(loaded: boolean) {
      this.loaded = loaded;
      for (const tell of told) tell();
    },
  };
}

describe("signing out in the office", () => {
  it("empties what the browser holds once the person is signed out, and not before", async () => {
    const client = kept();
    let out: () => void = () => undefined;
    const clerk = clerkWith(() => new Promise<void>((done) => (out = done)));
    const going = signOutOfOffice(clerk, client, "/sign-in");
    expect(clerk.signOut).toHaveBeenCalledWith({ redirectUrl: "/sign-in" });
    // The office is still on screen, and would ask for everything again.
    expect(held(client)).toBe(2);
    out();
    await going;
    expect(held(client)).toBe(0);
    // Remembered for Back, which then promises to open nothing again (session-gate.tsx).
    expect(signedOutOnPurpose()).toBe(true);
  });

  it("pressed before Clerk's script has come, waits for it to sign out and to empty", async () => {
    const client = kept();
    const clerk = clerkWith(() => Promise.resolve(), true);
    const going = signOutOfOffice(clerk, client, "/sign-in");
    const waits = async () => {
      await new Promise((done) => setTimeout(done));
      expect(clerk.signOut).not.toHaveBeenCalled();
      expect(held(client)).toBe(2);
    };
    await waits();
    // The script could not be loaded: nobody was signed out, so nothing is emptied.
    clerk.says(false);
    await waits();
    clerk.says(true);
    await going;
    expect(clerk.signOut).toHaveBeenCalledExactlyOnceWith({ redirectUrl: "/sign-in" });
    expect(held(client)).toBe(0);
  });

  it("keeps it when the sign-out failed: the person is still signed in", async () => {
    const client = kept();
    const clerk = clerkWith(() =>
      Promise.reject(new Error("Clerk could not be reached")),
    );
    await expect(signOutOfOffice(clerk, client, "/sign-in")).rejects.toThrow();
    expect(held(client)).toBe(2);
    expect(signedOutOnPurpose()).toBe(false);
  });

  it("keeps no answer that was still on its way", async () => {
    const client = kept();
    let answer: (rows: string[]) => void = () => undefined;
    const asked = client
      .fetchQuery({
        queryKey: ["hours"],
        queryFn: () => new Promise<string[]>((done) => (answer = done)),
      })
      .catch(() => undefined);
    await signOutOfOffice(
      clerkWith(() => Promise.resolve()),
      client,
      "/sign-in",
    );
    answer(["Luis Herrera"]);
    await asked;
    expect(held(client)).toBe(0);
  });

  it("is the one way out: no screen signs out past it", () => {
    for (const file of ["clerk-session.tsx", "clerk-passkeys.tsx"]) {
      const source = readFileSync(
        fileURLToPath(new URL(`../src/app/${file}`, import.meta.url)),
        "utf8",
      );
      expect(source, file).toContain("signOutOfOffice(");
      expect(source, file).not.toMatch(/\.signOut\(/);
    }
  });
});
