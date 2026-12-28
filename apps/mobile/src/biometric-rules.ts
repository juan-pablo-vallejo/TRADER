// When the phone offers Face ID or fingerprint sign-in, and what becomes of its key. Pure:
// the screens (biometric-offer.tsx, me.tsx, ui/phone-sign-in.tsx) ask these, as the
// office's passkey band asks apps/web/src/app/passkey-rules.ts.
//
// The key is the provider's (Clerk's biometric credentials, biometrics.ts): one per app
// installation, made for whoever was signed in when it was turned on. Which person that was
// is kept on the phone as their id, so a second person signing in by code is offered
// their own, which replaces the first's.

// Why the provider says the phone cannot sign in with its lock now (Clerk's
// BiometricCredentialAvailability.unavailableReason, read 2026-11-23), or null: it can.
export type Unavailable =
  | "environment_unavailable"
  | "native_api_disabled"
  | "feature_disabled"
  | "unsupported_platform"
  | "biometric_authentication_unavailable"
  | "no_local_credential"
  | "local_key_missing"
  | "server_credential_missing"
  | "server_credential_revoked";

// The reasons that mean only "no key here yet", on a phone that could hold one. Every other
// reason is a phone, a build or an instance that cannot: nothing is offered there.
const CAN_HOLD_ONE: ReadonlySet<Unavailable> = new Set([
  "no_local_credential",
  "local_key_missing",
  "server_credential_missing",
  "server_credential_revoked",
]);

export const canHoldKey = (reason: Unavailable | null): boolean =>
  reason === null || CAN_HOLD_ONE.has(reason);

// How a person came in. Only a code earns the offer: a sign-in by the key itself, or by Google
// or Apple, is not the first sign-in on this phone the offer is for, and the Demo door's
// people are shared by design and never hold one.
export type SignedInBy = "code" | "biometric" | "google" | "apple" | "demo";

export function offersBiometric(input: {
  by: SignedInBy;
  reason: Unavailable | null;
  // Who the phone's key was made for, by their id; null when none was.
  keyFor: string | null;
  // Who said "Not now" on this phone, by their id.
  declinedBy: string | null;
  // Who has just signed in.
  who: string;
}): boolean {
  if (input.by !== "code") return false;
  if (input.declinedBy === input.who) return false;
  if (!canHoldKey(input.reason)) return false;
  // A key that works, made for this person: nothing to offer. Made for someone else: theirs
  // is offered, and replaces it.
  return input.reason !== null || input.keyFor !== input.who;
}

// The sign-in screen's button for the key: shown only where a key works on this phone.
export const offersKeySignIn = (
  reason: Unavailable | null,
  keyFor: string | null,
): boolean => reason === null && keyFor !== null;

// Whether a sign-in by the key that did not go through means the key is gone: the provider
// refused it (the office signed the person out everywhere, or changed their address), or the
// phone holds none any more. Anything else says nothing of the key, which stays.
export const keyIsGone = (refused: boolean, reason: Unavailable | null): boolean =>
  refused || (reason !== null && canHoldKey(reason));

// Me's switch for it: on when this person's key is here, offered wherever one could be.
// `untold`: nobody can say, as before the provider has started (biometrics.ts).
export function keySwitch(
  reason: Unavailable | null,
  keyFor: string | null,
  who: string,
): "on" | "off" | "absent" | "untold" {
  if (reason === "environment_unavailable") return "untold";
  if (!canHoldKey(reason)) return "absent";
  return reason === null && keyFor === who ? "on" : "off";
}

// What me.get is told after a sign-in: by the key, when the key was made, so the server can
// refuse a key older than a change to the person's sign-in address. A key whose day the
// phone lost is taken as the oldest. Any other way in names no key.
export const keyCheck = (
  by: SignedInBy,
  madeAt: string | null,
): { keyMadeAt: Date } | undefined =>
  by === "biometric" ? { keyMadeAt: new Date(madeAt ?? 0) } : undefined;

// A sign-in the server refused (deactivated, no company has added the person, or the address
// changed since the key was made): when it came by the key, the key goes too, so the phone
// stops offering a way in that leads nowhere.
export const revokesKey = (by: SignedInBy): boolean => by === "biometric";
