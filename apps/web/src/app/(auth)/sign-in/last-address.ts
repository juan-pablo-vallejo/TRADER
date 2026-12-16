// The mobile number or email the last code sign-in in this browser was for, kept under one
// key in the browser's own storage and offered the next time (sign-in-form.tsx). It is
// written when a code is taken, stays through a sign-out, and is removed when the person
// asks for a different one. Nothing sends it anywhere from there: a code is sent to it only
// at the person's press. On the page it is shown by its ending alone, since an office's
// computer is often shared. The phone keeps its own the same way (apps/mobile,
// sign-in-steps.ts).
import { signInIdentifier, type SignInIdentifier } from "@trader/api/contract";

export const LAST_ADDRESS_KEY = "trader.sign-in.last";

export const keptOf = (to: SignInIdentifier): string =>
  to.kind === "phone" ? to.phone : to.email;

// Read by the function that reads the field: anything it would not take is nothing kept.
export const keptFrom = (stored: string | null): SignInIdentifier | null =>
  stored === null ? null : signInIdentifier(stored);

// A number's last four digits; an email's domain, with its `@`.
export const endingOf = (to: SignInIdentifier): string =>
  to.kind === "phone" ? to.phone.slice(-4) : to.email.slice(to.email.lastIndexOf("@"));

// The browser's storage may be refused (a private window, a policy): then nothing is kept
// and nothing is offered, and the form is as it always was.
export function readKept(): string | null {
  try {
    return window.localStorage.getItem(LAST_ADDRESS_KEY);
  } catch {
    return null;
  }
}

export function writeKept(to: SignInIdentifier | null): void {
  try {
    if (to === null) window.localStorage.removeItem(LAST_ADDRESS_KEY);
    else window.localStorage.setItem(LAST_ADDRESS_KEY, keptOf(to));
  } catch {
    // Not kept: the next sign-in asks for the address, as before.
  }
}
