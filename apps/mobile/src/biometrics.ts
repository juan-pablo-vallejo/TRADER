// Face ID or fingerprint sign-in: the phone's own lock, with its passcode standing in. Clerk's
// biometric credentials on a build with its key (@clerk/expo/biometrics, read 2026-11-23): a
// key made on this phone for the person signed in, a sign-in by it, and its revocation. The
// iOS Simulator cannot make such a key (Clerk's guide says so), so a build with no Clerk
// key (the development identity's) has a stand-in instead, which keeps the person on the phone and
// signs them in with the development headers: the simulators and Maestro walk every screen.
// When each is offered is biometric-rules.ts.
import { useAuth } from "@clerk/expo";
import { useBiometricCredentials } from "@clerk/expo/biometrics";
import { signInErrorCode, signInFailure, type SignInFailure } from "@trader/api/contract";
import {
  AuthenticationType,
  supportedAuthenticationTypesAsync,
} from "expo-local-authentication";
import { useEffect, useMemo, useState } from "react";
import { Platform } from "react-native";

import type { Unavailable } from "./biometric-rules";
import { clerkKey } from "./config";
import type { Session } from "./session";
import { deviceStore } from "./store/device";

// What the phone's lock is called on it: an iPhone's face or finger, any Android's.
type KeyName = "faceId" | "touchId" | "fingerprint";

type KeySignIn =
  | { ok: true; session: Session }
  // `cancelled`: the person closed the system's sheet, which says nothing. `refused`: the
  // provider answered that this key signs nobody in. `note`: what else is said of it.
  | { ok: false; cancelled: boolean; refused: boolean; note: SignInFailure };

type Biometrics = {
  name: KeyName;
  availability(): Promise<Unavailable | null>;
  // A key for whoever is signed in now; false when it was not made (cancelled, refused).
  enroll(session: Session, reason: string): Promise<boolean>;
  signIn(): Promise<KeySignIn>;
  // This phone's key, gone at the provider and on the phone. Needs the person still signed in.
  revokeHere(): Promise<void>;
};

// Where the phone keeps who its key is for (key-store.ts): read here, and by the clock by
// notification's task, which must not import the provider's hooks.
export { DECLINED_BY, KEY_FOR, KEY_MADE_AT } from "./key-store";

function useKeyName(): KeyName {
  const [name, setName] = useState<KeyName>(
    Platform.OS === "ios" ? "faceId" : "fingerprint",
  );
  useEffect(() => {
    if (Platform.OS !== "ios") return;
    void supportedAuthenticationTypesAsync()
      .then((kinds) => {
        if (
          kinds.includes(AuthenticationType.FINGERPRINT) &&
          !kinds.includes(AuthenticationType.FACIAL_RECOGNITION)
        ) {
          setName("touchId");
        }
      })
      .catch(() => undefined);
  }, []);
  return name;
}

const cancelled = (error: unknown): boolean => {
  const e = error as { code?: unknown; errors?: { code?: unknown }[] } | null;
  const codes = [
    e?.code,
    ...(Array.isArray(e?.errors) ? e.errors.map((x) => x?.code) : []),
  ];
  return codes.some((c) => typeof c === "string" && /cancel/i.test(c));
};

const FAILED = { ok: false, cancelled: false, refused: false, note: "failed" } as const;

// What the provider said of the key, from what its library threw: the server's own answer is
// the cause (@clerk/expo 4.16.1). Its limit on tries and a person it has locked out pass, so
// they say nothing of the key.
function refusal(error: unknown): { refused: boolean; note: SignInFailure } {
  const answer = (error as { cause?: unknown } | null)?.cause ?? error;
  const status = (answer as { status?: unknown } | null)?.status;
  const code = signInErrorCode(answer);
  if (code === "too_many_requests" || code === "user_locked")
    return { refused: false, note: signInFailure(code) };
  return {
    refused: typeof status === "number" && status >= 400 && status < 500,
    note: "failed",
  };
}

function useClerkBiometrics(): Biometrics {
  const credentials = useBiometricCredentials();
  // Clerk's object is the same before and after it loads. This one is made anew as it does,
  // so a screen that asked too early asks again.
  const { isLoaded } = useAuth();
  const name = useKeyName();
  return useMemo(
    () => ({
      name,
      // `environment_unavailable`: cannot tell, before Clerk has loaded or when it could not
      // be asked. It says nothing of the key.
      availability: async () => {
        if (!isLoaded) return "environment_unavailable";
        try {
          const { unavailableReason } = await credentials.getAvailability();
          return (unavailableReason ?? null) as Unavailable | null;
        } catch {
          return "environment_unavailable";
        }
      },
      enroll: async (_session, reason) => {
        try {
          await credentials.enroll({ reason });
          return true;
        } catch {
          return false;
        }
      },
      signIn: async () => {
        try {
          const result = await credentials.signIn();
          if (result.status !== "complete" || result.createdSessionId === null) {
            return FAILED;
          }
          await result.setActive({ session: result.createdSessionId });
          return { ok: true, session: { kind: "clerk" } };
        } catch (error) {
          return { ok: false, cancelled: cancelled(error), ...refusal(error) };
        }
      },
      revokeHere: async () => {
        try {
          await credentials.revokeCurrentDeviceCredential();
        } catch {
          // Nothing to undo: the server refuses this person whatever the key says.
        }
      },
    }),
    [credentials, isLoaded, name],
  );
}

// The stand-in's key: the development session it was made for, kept on the phone.
const STAND_IN_KEY = "stand-in-biometric";

function useStandInBiometrics(): Biometrics {
  const name: KeyName = Platform.OS === "ios" ? "faceId" : "fingerprint";
  return useMemo(
    () => ({
      name,
      availability: async () =>
        (await deviceStore.read(STAND_IN_KEY)) === null ? "no_local_credential" : null,
      enroll: async (session) => {
        if (session.kind !== "dev") return false;
        await deviceStore.write(STAND_IN_KEY, JSON.stringify(session));
        return true;
      },
      signIn: async () => {
        const kept = await deviceStore.read(STAND_IN_KEY);
        return kept === null
          ? FAILED
          : { ok: true, session: JSON.parse(kept) as Session };
      },
      revokeHere: async () => {
        await deviceStore.write(STAND_IN_KEY, null);
      },
    }),
    [name],
  );
}

// Which one a build has is fixed when it is built, so the hook is chosen once.
export const useBiometrics: () => Biometrics =
  clerkKey !== null ? useClerkBiometrics : useStandInBiometrics;
