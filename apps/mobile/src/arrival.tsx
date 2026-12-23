// The clock by notification inside the signed-in app: whether the office has it on (the last
// pull says) and what this phone allows, the regions and offers kept equal to what
// sync/arrival.ts decides after every pull, tap and change, the pages before the phone's
// prompts, and the tap on an offer. The phone keeps no switch of its own: only that it has
// shown the person the page once (askedKey).
//
// A tap on an offer, with the app warm or launched cold by it, goes to one handler: it opens
// Today, decides again from the phone's own state, asks for Face ID or fingerprint naming
// the act and the job, and on success writes through the provider's `tap`, the same
// capture() Today's button uses, so the stamp, the id, the saved mark and the sync request
// are the button's own. Clock out by an offer asks nothing more: the confirmation was the
// question. Cancelled, failed or locked out, nothing is recorded and Today shows its button;
// the phone's passcode never stands in (sync/arrival.ts, confirmWith). A tap that arrives
// before what is on has been read waits for it.
//
// What the sync layer hears against the person (the server refusing the session) and what
// the provider says of the key are written for the background task too (heldKey), so either
// turns the feature off without waiting for the app to come forward.
import * as LocalAuthentication from "expo-local-authentication";
import * as Notifications from "expo-notifications";
import { usePathname, useRouter } from "expo-router";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { AppState, Platform } from "react-native";

import { applyNotices, backgroundAllowed, registerRegions } from "./arrival-task";
import { KEY_FOR, useBiometrics } from "./biometrics";
import { arrivalBuild } from "./config";
import { useStrings } from "./i18n";
import { nextLocationStep, refreshLocation } from "./location";
import { deviceStore } from "./store/device";
import {
  active,
  actOnTap,
  arrivalStatus,
  askedKey,
  carryOut,
  confirmWith,
  heldKey,
  heldSession,
  keyRead,
  noteAfter,
  onceEach,
  opensPage,
  strongEnough,
  type ArrivalNote,
  type Enabled,
  type Held,
  type OfferRef,
} from "./sync/arrival";
import { useSync } from "./sync/provider";
import { stampsOn } from "./sync/today";

export type { ArrivalNote };

type Value = {
  status: ReturnType<typeof arrivalStatus>;
  active: boolean;
  note: ArrivalNote | null;
  clearNote: () => void;
  // Read again what the phone allows: after Me changed the key or the page was answered.
  refresh: () => void;
};
const ArrivalContext = createContext<Value | null>(null);

// The pages outside the tabs (app/arrival-page.tsx) say what the phone allows changed.
const listeners = new Set<() => void>();
export const arrivalChanged = () => listeners.forEach((l) => l());

const offerOf = (response: Notifications.NotificationResponse): OfferRef | null => {
  const offer = (
    response.notification.request.content.data as { arrival?: OfferRef } | null
  )?.arrival;
  return offer !== undefined &&
    (offer.act === "in" || offer.act === "out") &&
    typeof offer.personId === "string"
    ? offer
    : null;
};

const responseKey = (response: Notifications.NotificationResponse) =>
  `${response.notification.request.identifier}@${response.notification.date}`;

export function ArrivalProvider({ children }: { children: ReactNode }) {
  const { t } = useStrings();
  const strings = useRef(t);
  strings.current = t;
  const { snapshot, clock, tap, refused, taken } = useSync();
  const router = useRouter();
  const biometrics = useBiometrics();
  const data = snapshot?.data ?? null;
  const me = data?.me.id ?? null;

  // This phone has shown the person the page: it does not open by itself again.
  const [asked, setAsked] = useState(false);
  const [keyOn, setKeyOn] = useState(false);
  // The key is known gone: written against the person, and never on an answer that could
  // not tell (sync/arrival.ts, keyRead).
  const [keyGone, setKeyGone] = useState(false);
  const wasGone = useRef(false);
  const [background, setBackground] = useState(false);
  const [strong, setStrong] = useState(true);
  const [notifications, setNotifications] = useState(true);
  const [note, setNote] = useState<ArrivalNote | null>(null);
  const [reads, setReads] = useState(0);
  // What is on has been read once: a tap waits for it.
  const [read, setRead] = useState(false);
  // What was written against the person before this start (heldKey).
  const [keptHeld, setKeptHeld] = useState<string | null>(null);
  const refresh = useCallback(() => setReads((n) => n + 1), []);

  useEffect(() => {
    if (me === null) return;
    let live = true;
    void (async () => {
      const shown = (await deviceStore.read(askedKey(me))) !== null;
      const reason = await biometrics.availability();
      const keyFor = await deviceStore.read(KEY_FOR);
      const always = await backgroundAllowed();
      const told = await Notifications.getPermissionsAsync()
        .then((p) => p.granted)
        .catch(() => false);
      const held = await deviceStore.read(heldKey(me));
      const level = await LocalAuthentication.getEnrolledLevelAsync().catch(
        () => LocalAuthentication.SecurityLevel.BIOMETRIC_STRONG,
      );
      if (!live) return;
      const key = keyRead({
        reason,
        keyFor,
        me,
        gone: wasGone.current || held === "key",
      });
      wasGone.current = key.gone;
      setKeyGone(key.gone);
      setStrong(strongEnough(Platform.OS, level));
      setKeptHeld(held);
      setAsked(shown);
      setKeyOn(key.on);
      setBackground(always);
      setNotifications(told);
      setRead(true);
    })();
    return () => {
      live = false;
    };
    // `biometrics` is another object once Clerk has loaded (biometrics.ts): read again then.
  }, [me, biometrics, reads]);

  // Read again as the app comes forward (a permission changed in Settings) and when a page
  // says what the phone allows changed.
  useEffect(() => {
    const forward = AppState.addEventListener("change", (state) => {
      if (state === "active") refresh();
    });
    listeners.add(refresh);
    return () => {
      forward.remove();
      listeners.delete(refresh);
    };
  }, [refresh]);

  // The session is held refused from the moment a call is refused until one is taken; from a
  // start, as it was last written, until the server takes a call (heldSession).
  const sessionHeld = heldSession({ refused, taken, kept: keptHeld });
  const held: Held | null = sessionHeld ? "session" : keyGone ? "key" : null;
  useEffect(() => {
    if (me === null || !read) return;
    void deviceStore.write(heldKey(me), held).catch(() => undefined);
  }, [me, read, held]);

  // A phone that cannot confirm watches nothing: the regions go with the next decision, and
  // the task then has nothing to wake for.
  const enabled: Enabled = useMemo(
    () => ({
      keyOn,
      accepted: !sessionHeld,
      background,
      build: arrivalBuild,
      strong,
    }),
    [strong, keyOn, sessionHeld, background],
  );
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;
  const on = active(data, enabled);

  // The regions and offers follow the pull, the clock and what is on, once what the phone
  // allows has been read: a decision made before that would take for off what is on. Each
  // decision is carried out whole, whatever this screen does meanwhile: a pull sets the
  // snapshot and then the records, two renders, and a decision dropped half-way would
  // leave the phone unlike what is kept (sync/arrival.ts, step).
  useEffect(() => {
    if (data === null || !read) return;
    void carryOut(
      deviceStore,
      { kind: "reconcile" },
      { now: Date.now(), enabled },
      { notices: applyNotices, regions: registerRegions },
    );
  }, [data, clock, enabled, read]);

  const status = arrivalStatus({
    role: data?.me.role ?? "worker",
    offered: data?.arrivalOffer ?? false,
    keyOn,
    build: arrivalBuild,
    strong,
    background,
    notifications,
  });

  // The pages before the phone's prompts. Page 2 opens by itself once the office has turned
  // the clock by notification on and nothing but the phone's permissions stands in its way,
  // once a phone and person (opensPage); it brings page 1 inside it where the phone was
  // never asked for location. Otherwise page 1 alone, for a worker whose taps are stamped:
  // shown once, when the phone has never been asked.
  // Once a start of the app at most, whatever the store then holds: a mark that would not
  // write must not open the page each time the app comes forward. And page 1 is not opened
  // under page 2 by an answer that comes after it.
  // While page 1 is up, page 2 waits for it to close, and then brings no page 1 inside.
  const onPageOne = usePathname() === "/location-page";
  const opens = read && !onPageOne && opensPage(status, asked);
  const paged = useRef(false);
  const opened = useRef(false);
  useEffect(() => {
    if (me === null || data === null || !read) return;
    if (opens && !opened.current) {
      opened.current = true;
      paged.current = true;
      setAsked(true);
      void deviceStore.write(askedKey(me), "yes").catch(() => undefined);
      router.push("/arrival-page");
      return;
    }
    if (paged.current || data.me.role !== "worker" || !stampsOn(data)) return;
    paged.current = true;
    void nextLocationStep().then((next) => {
      if (next === "page" && !opened.current) router.push("/location-page");
    });
  }, [me, data, read, opens, router]);

  // One handler for a tap on an offer, warm or cold.
  const snapshotRef = useRef(data);
  snapshotRef.current = data;
  const handling = useRef(false);
  const handle = useCallback(
    async (offer: OfferRef) => {
      router.navigate("/today");
      if (handling.current) return;
      handling.current = true;
      try {
        const kept = snapshotRef.current;
        // Turned off: the notification was only a reminder, and Today opens as it is.
        if (!active(kept, enabledRef.current)) return;
        if (kept !== null && stampsOn(kept)) void refreshLocation();
        setNote(
          await noteAfter(
            actOnTap(deviceStore, offer, {
              now: Date.now,
              enabled: enabledRef.current,
              confirm: confirmWith(
                LocalAuthentication.authenticateAsync,
                (act, job) => {
                  const s = strings.current.arrival;
                  return act === "in" ? s.promptIn(job) : s.promptOut(job);
                },
                strings.current.arrival.cancel,
              ),
              capture: tap,
            }),
          ),
        );
      } finally {
        handling.current = false;
      }
    },
    [router, tap],
  );

  // A tap waits here until the person and what is on are known, warm or cold.
  const ready = me !== null && data !== null && read;
  const readyRef = useRef(ready);
  readyRef.current = ready;
  const waiting = useRef<OfferRef | null>(null);
  const drain = useCallback(() => {
    const offer = waiting.current;
    if (offer === null || !readyRef.current) return;
    waiting.current = null;
    void handle(offer);
  }, [handle]);

  // A cold start's tap may come by both ways below: handled once (onceEach).
  const once = useRef(onceEach());

  useEffect(() => {
    const tapped = Notifications.addNotificationResponseReceivedListener((response) => {
      const offer = offerOf(response);
      if (offer === null || !once.current(responseKey(response))) return;
      void Notifications.clearLastNotificationResponseAsync().catch(() => undefined);
      router.navigate("/today");
      waiting.current = offer;
      drain();
    });
    return () => tapped.remove();
  }, [drain, router]);

  // Launched by the tap: the response is read once, and waits as any other.
  const cold = useRef(false);
  useEffect(() => {
    if (cold.current) return;
    cold.current = true;
    void Notifications.getLastNotificationResponseAsync()
      .then((response) => {
        if (response === null) return;
        const offer = offerOf(response);
        if (offer === null || !once.current(responseKey(response))) return;
        void Notifications.clearLastNotificationResponseAsync().catch(() => undefined);
        waiting.current = offer;
        drain();
      })
      .catch(() => undefined);
  }, [drain]);

  useEffect(() => {
    if (ready) drain();
  }, [ready, drain]);

  const clearNote = useCallback(() => setNote(null), []);
  const value = useMemo(
    () => ({ status, active: on, note, clearNote, refresh }),
    // `status` is rebuilt each render: its three fields say when it changed.
    [status.shown, status.state, status.why, on, note, clearNote, refresh],
  );
  return <ArrivalContext.Provider value={value}>{children}</ArrivalContext.Provider>;
}

export function useArrival(): Value {
  const value = useContext(ArrivalContext);
  if (value === null) throw new Error("useArrival needs ArrivalProvider above it");
  return value;
}
