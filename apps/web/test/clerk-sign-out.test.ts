// Signing out in the office (clerk-sign-out.ts): what the browser holds was answered for the
// person signing out, and Back would draw it again. Clerk is stood in for; the real thing,
// Back included, is e2e/clerk.local.ts's.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it, vi } from "vitest";

import { signOutOfOffice } from "../src/app/clerk-sign-out";
import { makeQueryClient } from "../src/app/query-client";

const kept = () => {
  const client = makeQueryClient();
  client.setQueryData(["me"], { name: "Dana Ortiz" });
  client.setQueryData(["invoices"], [{ customer: "Whitmore Residence" }]);
  return client;
};
const held = (client: ReturnType<typeof kept>) => client.getQueryCache().getAll().length;

describe("signing out in the office", () => {
  it("empties what the browser holds once the person is signed out, and not before", async () => {
    const client = kept();
    let out: () => void = () => undefined;
    const signOut = vi.fn(() => new Promise<void>((done) => (out = done)));
    const going = signOutOfOffice({ signOut }, client, "/sign-in");
    expect(signOut).toHaveBeenCalledWith({ redirectUrl: "/sign-in" });
    // The office is still on screen, and would ask for everything again.
    expect(held(client)).toBe(2);
    out();
    await going;
    expect(held(client)).toBe(0);
  });

  it("keeps it when the sign-out failed: the person is still signed in", async () => {
    const client = kept();
    const signOut = () => Promise.reject(new Error("Clerk could not be reached"));
    await expect(signOutOfOffice({ signOut }, client, "/sign-in")).rejects.toThrow();
    expect(held(client)).toBe(2);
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
    await signOutOfOffice({ signOut: () => Promise.resolve() }, client, "/sign-in");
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
