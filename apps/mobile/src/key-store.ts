// The keys under which the phone's store keeps Face ID or fingerprint sign-in's facts
// (biometrics.ts), apart from the provider's code so the clock by notification's background
// task (arrival-task.ts) can read them.

// Who the phone's key was made for, and who said "Not now", each by their id.
export const KEY_FOR = "biometric-key-for";
// When this phone's key was made, as an ISO instant.
export const KEY_MADE_AT = "biometric-key-made-at";
export const DECLINED_BY = "biometric-declined-by";
// The mobile number or email the last code sign-in on this phone was for, offered the next
// time (sign-in-steps.ts, keptOf). It outlives a sign-out.
export const LAST_ADDRESS = "sign-in-last-address";
