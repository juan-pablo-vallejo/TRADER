// Page 2, "The clock by notification": shown once by itself when the office has turned it on
// for the worker (arrival.tsx), and again from Me's "Set it up", before anything is asked.
// It lists what this phone will ask for, from what the phone allows as the page opens. Its
// button then asks, in order, for what is missing: notifications;
// location while in use, through page 1 when the phone was never asked; then location all
// the time ("Always" on an iPhone; on Android 11 and later the system's settings page opens,
// and the button says so: Expo's Location page, read 2026-12-14, "On Android 11 or higher:
// this method will open the system settings page"). Precise location is needed too: a
// geofence cannot work on an approximate one. Stopped anywhere, it stays off and nothing is
// registered; the page says so first, with what the phone allows, and opens the phone's
// settings, where a refusal is undone; the first button stays while the phone may still ask.
// On Android's settings page the request's answer may come before the person has chosen:
// what is allowed is read again when the app comes back to the front, and only then is it
// settled; an answer that came without the app leaving at all is settled at once
// (sync/arrival.ts, settingsStep). Nothing is kept here: allowing it on the phone is the
// person's answer, and arrival.tsx reads it.
import * as Location from "expo-location";
import * as Notifications from "expo-notifications";
import { useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { AppState, Linking, Platform } from "react-native";

import { arrivalChanged } from "../arrival";
import { backgroundAllowed } from "../arrival-task";
import { NBSP } from "../format";
import { useStrings } from "../i18n";
import { askLocation } from "../location";
import { pageAsks, settingsStep, type Allowed } from "../sync/arrival";
import { Disclosure } from "../ui/disclosure";

const opensSettings =
  Platform.OS === "android" &&
  typeof Platform.Version === "number" &&
  Platform.Version >= 30;

// What the phone allows now, of the three things the page asks for.
async function readAllowed(): Promise<Allowed> {
  const granted = (p: Promise<{ granted: boolean }>) =>
    p.then((answer) => answer.granted).catch(() => false);
  return {
    notifications: await granted(Notifications.getPermissionsAsync()),
    whileUsing: await granted(Location.getForegroundPermissionsAsync()),
    always: await backgroundAllowed(),
  };
}

// Whether the phone would still ask for the first thing that is missing.
async function mayAsk(): Promise<boolean> {
  const told = await Notifications.getPermissionsAsync();
  if (!told.granted) return told.canAskAgain;
  const fore = await Location.getForegroundPermissionsAsync();
  if (!fore.granted) return fore.canAskAgain;
  if (fore.ios?.accuracy === "reduced" || fore.android?.accuracy === "coarse") {
    return false;
  }
  const always = await Location.getBackgroundPermissionsAsync();
  return !always.granted && always.canAskAgain;
}

export default function ArrivalPage() {
  const { t } = useStrings();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState(false);
  const [again, setAgain] = useState(false);
  // Page 1 comes inside this one when the phone was never asked for location.
  const [first, setFirst] = useState(false);
  // What the phone allowed as the page opened, and what it allows now.
  const [atOpen, setAtOpen] = useState<Allowed | null>(null);
  const [allowed, setAllowed] = useState<Allowed | null>(null);
  const leave = () => (router.canGoBack() ? router.back() : router.replace("/me"));

  // Whether the app has left for the settings page since the request, and whether it is
  // waiting to come back from it.
  const away = useRef(false);
  const awaiting = useRef(false);

  const reread = async (): Promise<Allowed> => {
    const now = await readAllowed();
    setAllowed(now);
    return now;
  };

  // What is allowed now decides: on, off, or wait for the settings page.
  const settle = async (left: boolean, back: boolean): Promise<"on" | "wait" | "off"> => {
    const now = await reread();
    return settingsStep({ allowed: now.always, opensSettings, left, back });
  };

  const always = async (): Promise<"on" | "wait" | "off"> => {
    const fore = await Location.getForegroundPermissionsAsync();
    if (fore.ios?.accuracy === "reduced" || fore.android?.accuracy === "coarse") {
      return "off";
    }
    away.current = false;
    await Location.requestBackgroundPermissionsAsync().catch(() => undefined);
    return settle(away.current, away.current && AppState.currentState === "active");
  };

  // The page ends once: coming back to the front and the request's own answer may both
  // find everything allowed.
  const done = useRef(false);
  const finish = (next: boolean | "on" | "wait" | "off") => {
    if (done.current) return;
    if (next === "wait") {
      awaiting.current = true;
      return;
    }
    setBusy(false);
    void reread().catch(() => undefined);
    if (next === true || next === "on") {
      done.current = true;
      arrivalChanged();
      leave();
    } else {
      setRefused(true);
      void mayAsk()
        .catch(() => false)
        .then(setAgain);
    }
  };

  useEffect(() => {
    void readAllowed().then((now) => {
      setAtOpen(now);
      setAllowed(now);
    });
    const change = AppState.addEventListener("change", (state) => {
      if (state !== "active") {
        away.current = true;
        return;
      }
      if (awaiting.current) {
        awaiting.current = false;
        void settle(true, true)
          .catch(() => "off" as const)
          .then(finish);
        return;
      }
      // Back from the phone's settings after a refusal: what was allowed there is read,
      // and the page is done once nothing is missing.
      void reread()
        .then((now) => {
          if (now.notifications && now.always) finish("on");
        })
        .catch(() => undefined);
    });
    return () => change.remove();
    // Once: settle and finish read refs, the phone and the router, never a stale value.
  }, []);

  const go = async () => {
    setBusy(true);
    setRefused(false);
    try {
      let told = await Notifications.getPermissionsAsync();
      if (!told.granted && told.canAskAgain) {
        told = await Notifications.requestPermissionsAsync({
          ios: { allowAlert: true, allowSound: true, allowBadge: false },
        });
      }
      if (!told.granted) return finish(false);
      const fore = await Location.getForegroundPermissionsAsync();
      if (fore.status === "undetermined" && fore.canAskAgain) {
        await reread();
        setBusy(false);
        setFirst(true);
        return;
      }
      if (!fore.granted) return finish(false);
      finish(await always());
    } catch {
      finish(false);
    }
  };

  if (first) {
    return (
      <Disclosure
        testID="location-page"
        title={t.locationPage.title}
        sign="location"
        body={t.locationPage.body}
        busy={busy}
        action={{
          label: t.locationPage.continue,
          onPress: () => {
            setBusy(true);
            void (async () => {
              const granted = await askLocation();
              setFirst(false);
              finish(granted && (await always().catch(() => false)));
            })();
          },
        }}
        onNotNow={leave}
      />
    );
  }

  const asks =
    atOpen === null || allowed === null
      ? []
      : pageAsks(atOpen, allowed).map((x) => ({
          key: x.ask,
          label: t.arrival.asks[x.ask],
          allowed: x.allowed,
        }));

  return (
    <Disclosure
      testID="arrival-page"
      title={t.arrival.title}
      sign="bell"
      // The owner's words as they are, with the name of an iPhone's lock kept on one line.
      body={t.arrival.body.replace("Face ID", `Face${NBSP}ID`)}
      asks={asks}
      busy={busy}
      action={{
        label: opensSettings ? t.arrival.toSettings : t.arrival.continue,
        onPress: () => void go(),
      }}
      onNotNow={leave}
      refused={
        refused
          ? {
              why: t.arrival.refused,
              onSettings: () => void Linking.openSettings().catch(() => undefined),
              again,
            }
          : null
      }
    />
  );
}
