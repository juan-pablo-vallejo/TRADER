// The clock by notification, the part that touches the phone: the geofencing task, the
// regions it watches and the offers it shows. What to do is decided by sync/arrival.ts from
// the phone's own store; this carries it out. Nothing here writes an entry and nothing here
// makes a network call: a notification is only an offer, and the tap on it is handled by
// arrival.tsx, through Face ID or fingerprint and the same capture() Today uses.
//
// The task is defined at this module's top level, and the root layout imports the module,
// so it is there when the phone wakes the app for a region event with no screen mounted
// (Expo's TaskManager page, read 2026-12-14: "It must be called in the global scope ... In
// Expo Router projects ... import that file at the top of your root layout").
//
// What the installed packages do (their source, read 2026-12-14), where Expo's pages say less:
// - iPhone: startGeofencingAsync checks only the "Always" permission
//   (expo-location ios/LocationModule.swift, ensureBackgroundLocationPermissions) and
//   monitors CLCircularRegions, which wake a closed app; it needs no `location` background
//   mode, so app.json leaves isIosBackgroundLocationEnabled false. A region's state is asked
//   for as it is registered (requestStateForRegion), so registering again after a restart
//   reports "inside" at once.
// - Android: the geofence's PendingIntent goes to expo-task-manager's TaskBroadcastReceiver;
//   TaskService restores the registered tasks from its saved preferences and, when the app's
//   JavaScript is not running, loads it headless (RNHeadlessAppLoader, registered by
//   expo-modules-core) to run this task. Expo's Location page says a terminated app is not
//   restarted; the installed source does try, and the field check decides which holds.
//   Geofences are set with an initial trigger on enter and exit.
import { getLocales } from "expo-localization";
import * as Location from "expo-location";
import * as Notifications from "expo-notifications";
import * as TaskManager from "expo-task-manager";
import { Platform } from "react-native";

import { KEY_FOR } from "./key-store";
import { arrivalBuild } from "./config";
import { wallTime } from "./format";
import type { Catalog, Language } from "./i18n/catalog";
import { en } from "./i18n/en";
import { es } from "./i18n/es";
import { preferred } from "./i18n/preferred";
import { deviceStore } from "./store/device";
import {
  allowsGeofence,
  atSignOut,
  EMPTY_KEPT,
  enabledFrom,
  carryOut,
  heldKey,
  updateKept,
  type Enabled,
  type Notice,
  type OfferRef,
  type Region,
} from "./sync/arrival";
import { readSnapshot } from "./sync/engine";
import { color } from "./theme";

export const ARRIVAL_TASK = "trader-arrival";
export const ARRIVAL_CHANNEL = "arrival";
// The regions last handed to the phone, so the same set is not registered again.
const REGIONS_KEY = "arrival-regions";

// The language chosen in the app (i18n/index.tsx keeps it under this key), else the phone's.
async function chosenLanguage(): Promise<Language> {
  const kept = await deviceStore.read("language");
  return kept === "en" || kept === "es"
    ? kept
    : preferred(getLocales().map((l) => l.languageCode));
}

// Allowed all the time, and precisely: geofencing needs both (sync/arrival.ts, allowsGeofence).
export async function backgroundAllowed(): Promise<boolean> {
  try {
    return allowsGeofence(
      await Location.getBackgroundPermissionsAsync(),
      await Location.getForegroundPermissionsAsync(),
    );
  } catch {
    return false;
  }
}

// What the phone holds of what the feature needs, read from the phone alone; whether the
// office has it on is in the last pull's snapshot, which the decision reads itself
// (sync/arrival.ts, active). The key is this person's when the phone's key was
// made for them (biometrics.ts), and neither it nor the session is held against them by what
// the app last heard: the provider saying the key no longer works, or the server refusing
// the session (arrival.tsx writes it as soon as it hears either).
//
// What this cannot know: a key revoked or a session refused on the server since the app last
// heard from it (a sync cycle, or the app coming forward). The task makes no network call, by
// rule, so in that window offers may still come. It is harmless: a tap records nothing
// without a face or finger enrolled on this phone, which is any the phone's owner enrolled,
// not only the person's; but whoever confirms holds the phone signed in as that person, who
// can already tap Today's button, and the entry written is the one that button would write
// for the person signed in. Under a refused
// session that entry stays on the phone and the server takes nothing from it until they sign
// in again; under a revoked key the session still holds, and the entry is theirs, as a tap on
// the button would be.
export async function enabledHere(me: string): Promise<Enabled> {
  return enabledFrom({
    me,
    keyFor: await deviceStore.read(KEY_FOR),
    held: await deviceStore.read(heldKey(me)),
    background: await backgroundAllowed(),
    build: arrivalBuild,
  });
}

// A request set for a time this near is shown at once.
const SOON_MS = 1000;

const remove = async (id: string) => {
  await Notifications.cancelScheduledNotificationAsync(id).catch(() => undefined);
  await Notifications.dismissNotificationAsync(id).catch(() => undefined);
};

// Shows, sets for later or takes away the notifications, on their own Android channel, in
// the order decided: one that takes another's place comes after that one's removal. One
// set for a time already here is shown: Android drops a request whose time has passed
// (expo-notifications 58.1.9's source, ExpoSchedulingDelegate.kt, read 2026-12-15).
export async function applyNotices(notices: readonly Notice[]): Promise<void> {
  if (notices.length === 0) return;
  const language = await chosenLanguage();
  const t: Catalog = language === "es" ? es : en;
  const adding = notices.some((n) => n.do !== "remove");
  if (adding && Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync(ARRIVAL_CHANNEL, {
      name: t.arrival.channel,
      importance: Notifications.AndroidImportance.HIGH,
      lightColor: color.action,
    });
  }
  for (const n of notices) {
    if (n.do === "remove") {
      await remove(n.id);
      continue;
    }
    const { offer } = n;
    // A plain reminder of the shift's end carries no offer: a tap on it opens Today.
    const data: { arrival: OfferRef } | undefined = offer.plain
      ? undefined
      : {
          arrival: {
            act: offer.act,
            shiftId: offer.shiftId,
            jobId: offer.jobId,
            personId: offer.personId,
          },
        };
    const now = n.do === "show" || offer.at <= Date.now() + SOON_MS;
    const ended = offer.wall === null ? "" : wallTime(offer.wall, language);
    await Notifications.scheduleNotificationAsync({
      identifier: offer.id,
      content: {
        // The shift's end reads as the reminder of it does, with the offer in its sentence.
        title:
          offer.act === "in"
            ? t.arrival.inTitle(offer.jobName)
            : offer.wall !== null
              ? t.reminders.endTitle(offer.jobName)
              : t.arrival.outTitle(offer.jobName),
        body:
          offer.act === "in"
            ? t.arrival.inBody
            : offer.wall === null
              ? t.arrival.outBody
              : offer.plain
                ? t.reminders.endBody(ended)
                : t.arrival.endBody(ended),
        data,
        sound: true,
      },
      trigger: now
        ? Platform.OS === "android"
          ? { channelId: ARRIVAL_CHANNEL }
          : null
        : {
            type: Notifications.SchedulableTriggerInputTypes.DATE,
            date: offer.at,
            channelId: ARRIVAL_CHANNEL,
          },
    });
  }
}

// Hands the phone exactly these regions, or stops watching when there are none.
export async function registerRegions(regions: readonly Region[]): Promise<void> {
  try {
    const started = await Location.hasStartedGeofencingAsync(ARRIVAL_TASK);
    if (regions.length === 0) {
      if (started) await Location.stopGeofencingAsync(ARRIVAL_TASK);
      await deviceStore.write(REGIONS_KEY, null);
      return;
    }
    const wanted = JSON.stringify(regions);
    if (started && (await deviceStore.read(REGIONS_KEY)) === wanted) return;
    await Location.startGeofencingAsync(
      ARRIVAL_TASK,
      regions.map((r) => ({ ...r, notifyOnEnter: true, notifyOnExit: true })),
    );
    await deviceStore.write(REGIONS_KEY, wanted);
  } catch {
    // Refused (no "Always"): nothing watched, and Me says why.
  }
}

// Signing out: every region, every arrival notification and every shift reminder gone, and
// nothing kept of the offers. In the kept state's own queue, so a decision still being
// carried out ends first and nothing it shows or watches outlives the sweep.
export async function stopArrival(): Promise<void> {
  const sweep = async () => {
    await registerRegions([]);
    try {
      const scheduled = await Notifications.getAllScheduledNotificationsAsync();
      const presented = await Notifications.getPresentedNotificationsAsync();
      const ids = [
        ...new Set([
          ...scheduled.map((n) => n.identifier),
          ...presented.map((n) => n.request.identifier),
        ]),
      ];
      for (const id of atSignOut(ids)) await remove(id);
    } catch {
      // Nothing more the phone will do.
    }
  };
  const me = (await readSnapshot(deviceStore))?.data.me.id;
  if (me === undefined) return sweep();
  await updateKept(deviceStore, me, async () => {
    await sweep();
    return EMPTY_KEPT;
  });
}

type GeofenceData = {
  eventType: Location.LocationGeofencingEventType;
  region: Location.LocationRegion;
};

TaskManager.defineTask<GeofenceData>(ARRIVAL_TASK, async ({ data, error }) => {
  if (error !== null || data?.region?.identifier === undefined) return;
  const me = (await readSnapshot(deviceStore))?.data.me.id;
  if (me === undefined) return;
  const regionId = data.region.identifier;
  const event =
    data.eventType === Location.LocationGeofencingEventType.Enter
      ? ({ kind: "entered", regionId } as const)
      : ({ kind: "left", regionId } as const);
  // The notices, and never the regions: the app registers those as it comes forward, and
  // registering from inside a region's own event would report the region again.
  await carryOut(
    deviceStore,
    event,
    { now: Date.now(), enabled: await enabledHere(me) },
    { notices: applyNotices, regions: () => Promise.resolve() },
  );
});
