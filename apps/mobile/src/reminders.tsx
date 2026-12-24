// Shift reminders, the part that touches the phone. What to remind of is decided by one
// pure function (sync/reminders.ts); this keeps the phone's pending notifications equal to
// its answer, after every pull, every tap and each time the app comes forward, in the
// language chosen in the app.
//
// Local notifications only: the phone's own alarm, set from the shifts and entries it already
// holds. The reminder of an entry that waits sends nothing: it asks for the app to be opened.
// No push token is ever asked for, and the build carries no push entitlement (app.json,
// `enableRemoteNotifications: false`). No exact-alarm permission either, so on Android a
// reminder may come a few minutes late.
//
// Always on: there is no switch. The phone's permission is asked once, when the app opens
// signed in; refused, the app works as before, and Me says how to allow them.
import * as Notifications from "expo-notifications";
import { useRouter } from "expo-router";
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { AppState, Platform } from "react-native";

import { useStrings } from "./i18n";
import { useArrival } from "./arrival";
import { deviceStore } from "./store/device";
import { inTurn } from "./sync/arrival";
import { readSnapshot } from "./sync/engine";
import { useSync } from "./sync/provider";
import { reconcile, reminders, reminderWords, takenBack } from "./sync/reminders";
import { color } from "./theme";

const CHANNEL = "shifts";

type Value = {
  // The phone refused notifications: Me says so, and how to allow them.
  refused: boolean;
};
const RemindersContext = createContext<Value | null>(null);

// A reminder that arrives while the app is in front is still shown: the person may be
// looking at Week, not at the clock.
Notifications.setNotificationHandler({
  handleNotification: () =>
    Promise.resolve({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
});

async function allowed(ask: boolean): Promise<boolean> {
  let permission = await Notifications.getPermissionsAsync();
  if (!permission.granted && ask && permission.canAskAgain) {
    permission = await Notifications.requestPermissionsAsync({
      ios: { allowAlert: true, allowSound: true, allowBadge: false },
    });
  }
  return permission.granted;
}

export function RemindersProvider({ children }: { children: ReactNode }) {
  const { t, language } = useStrings();
  const { snapshot, records, clock } = useSync();
  const arrival = useArrival().active;
  const router = useRouter();
  // Asked once, as the app opens signed in (the phone itself never asks twice), and read
  // again each time the app comes back: allowed in Settings meanwhile, reminders start.
  const [granted, setGranted] = useState<boolean | null>(null);
  // How many times the app has come forward. Opened over a dying signal and closed again
  // before its cycle ends, it has still been open with an entry that waits.
  const [opened, setOpened] = useState(0);
  useEffect(() => {
    void allowed(true)
      .catch(() => false)
      .then(setGranted);
    const back = AppState.addEventListener("change", (state) => {
      if (state !== "active") return;
      setOpened((n) => n + 1);
      void allowed(false)
        .catch(() => false)
        .then(setGranted);
    });
    return () => back.remove();
  }, []);

  // A tap on a reminder opens Today.
  useEffect(() => {
    const tapped = Notifications.addNotificationResponseReceivedListener(() => {
      router.navigate("/today");
    });
    return () => tapped.remove();
  }, [router]);

  // The pending set follows the pull, the entries still here, the clock, the permission and
  // the language: this runs after every pull and every tap, because each changes one of them.
  const data = snapshot?.data ?? null;
  useEffect(() => {
    if (granted === null) return;
    let live = true;
    const apply = async () => {
      // Signed out while this waited its turn: the sweep has been, and nothing is set.
      const held = (await readSnapshot(deviceStore))?.data.me.id;
      if (!live || held !== data?.me.id) return;
      const enabled = granted && data !== null;
      const pending = (await Notifications.getAllScheduledNotificationsAsync()).map(
        (n) => n.identifier,
      );
      const shown = await Notifications.getPresentedNotificationsAsync().then(
        (list) => list.map((n) => n.request.identifier),
        () => [],
      );
      // The store's own, not the screens': as the app starts, and after each pull, these are
      // drawn a moment after the snapshot, and an entry that waits would pass for sent.
      const kept = held === undefined ? [] : await deviceStore.records(held);
      if (!live) return;
      const wanted = reminders({
        enabled,
        role: data?.me.role ?? "worker",
        shifts: data?.shifts ?? [],
        clock,
        offersOut: arrival,
        records: kept,
        pending,
        shown,
        inFront: AppState.currentState === "active",
        language,
        timeZone: data?.company.timezone ?? "UTC",
        now: Date.now(),
      });
      const { cancel, schedule } = reconcile(pending, wanted);
      for (const id of cancel) await Notifications.cancelScheduledNotificationAsync(id);
      if (schedule.length > 0 && Platform.OS === "android") {
        await Notifications.setNotificationChannelAsync(CHANNEL, {
          name: t.reminders.channel,
          importance: Notifications.AndroidImportance.HIGH,
          lightColor: color.action,
        });
      }
      for (const r of schedule) {
        // A plain reminder: a tap opens Today. While working with the clock by notification
        // on, the shift's end is that feature's own offer (arrival-task.ts), not one of these.
        await Notifications.scheduleNotificationAsync({
          identifier: r.id,
          content: { ...reminderWords(r, t.reminders, language), sound: true },
          trigger: {
            type: Notifications.SchedulableTriggerInputTypes.DATE,
            date: r.at,
            channelId: CHANNEL,
          },
        });
      }
      for (const id of takenBack(shown, wanted)) {
        await Notifications.dismissNotificationAsync(id);
      }
    };
    // In the turn the sign-out's sweep waits for (sync/arrival.ts, inTurn). A phone that will
    // not schedule is a phone without reminders, never a broken clock.
    void inTurn(deviceStore, apply).catch(() => undefined);
    return () => {
      live = false;
    };
  }, [granted, opened, data, records, clock, language, t, arrival]);

  const value = useMemo(() => ({ refused: granted === false }), [granted]);
  return <RemindersContext.Provider value={value}>{children}</RemindersContext.Provider>;
}

export function useReminders(): Value {
  const value = useContext(RemindersContext);
  if (value === null) throw new Error("useReminders needs RemindersProvider above it");
  return value;
}
