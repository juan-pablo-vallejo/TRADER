// Shift reminders, the part that touches the phone. What to remind of is decided by one
// pure function (sync/reminders.ts); this keeps the phone's pending notifications equal to
// its answer, after every pull and every tap, in the language chosen in the app.
//
// Local notifications only: the phone's own alarm, set from the shifts it already holds.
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

import { wallTime } from "./format";
import { useStrings } from "./i18n";
import { useArrival } from "./arrival";
import { useSync } from "./sync/provider";
import { reconcile, reminders } from "./sync/reminders";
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
  const { snapshot, clock } = useSync();
  const arrival = useArrival().active;
  const router = useRouter();
  // Asked once, as the app opens signed in (the phone itself never asks twice), and read
  // again each time the app comes back: allowed in Settings meanwhile, reminders start.
  const [granted, setGranted] = useState<boolean | null>(null);
  useEffect(() => {
    void allowed(true)
      .catch(() => false)
      .then(setGranted);
    const back = AppState.addEventListener("change", (state) => {
      if (state !== "active") return;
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

  // The pending set follows the pull, the clock, the permission and the language: this runs
  // after every pull and every tap, because each changes one of them.
  const data = snapshot?.data ?? null;
  useEffect(() => {
    if (granted === null) return;
    let live = true;
    const apply = async () => {
      const enabled = granted && data !== null;
      const wanted = reminders({
        enabled,
        role: data?.me.role ?? "worker",
        shifts: data?.shifts ?? [],
        clock,
        offersOut: arrival,
        timeZone: data?.company.timezone ?? "UTC",
        now: Date.now(),
      });
      const pending = await Notifications.getAllScheduledNotificationsAsync();
      if (!live) return;
      const { cancel, schedule } = reconcile(
        pending.map((p) => p.identifier),
        wanted,
      );
      for (const id of cancel) await Notifications.cancelScheduledNotificationAsync(id);
      if (schedule.length > 0 && Platform.OS === "android") {
        await Notifications.setNotificationChannelAsync(CHANNEL, {
          name: t.reminders.channel,
          importance: Notifications.AndroidImportance.HIGH,
          lightColor: color.action,
        });
      }
      for (const r of schedule) {
        const time = wallTime(r.wall, language);
        // The shift's end, while working with the clock by notification on, carries its
        // offer to clock out, for the person signed in (arrival.tsx): a tap on it asks for
        // Face ID or fingerprint and clocks out. On a break, or with it off, it is a plain
        // reminder, and a tap opens Today.
        const jobId = data?.shifts.find((s) => s.id === r.shiftId)?.job.id;
        const offer =
          r.offer && jobId !== undefined && data !== null
            ? {
                arrival: {
                  act: "out",
                  shiftId: r.shiftId,
                  jobId,
                  personId: data.me.id,
                },
              }
            : undefined;
        await Notifications.scheduleNotificationAsync({
          identifier: r.id,
          content: {
            title:
              r.kind === "start"
                ? t.reminders.startTitle(r.jobName)
                : t.reminders.endTitle(r.jobName),
            body:
              r.kind === "start"
                ? t.reminders.startBody(time)
                : r.offer
                  ? t.arrival.endBody(time)
                  : t.reminders.endBody(time),
            data: offer,
            sound: true,
          },
          trigger: {
            type: Notifications.SchedulableTriggerInputTypes.DATE,
            date: r.at,
            channelId: CHANNEL,
          },
        });
      }
    };
    // A phone that will not schedule is a phone without reminders, never a broken clock.
    void apply().catch(() => undefined);
    return () => {
      live = false;
    };
  }, [granted, data, clock, language, t, arrival]);

  const value = useMemo(() => ({ refused: granted === false }), [granted]);
  return <RemindersContext.Provider value={value}>{children}</RemindersContext.Provider>;
}

export function useReminders(): Value {
  const value = useContext(RemindersContext);
  if (value === null) throw new Error("useReminders needs RemindersProvider above it");
  return value;
}
