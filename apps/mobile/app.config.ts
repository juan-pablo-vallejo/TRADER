// The app's config is app.json; this changes two things in it at build time.
//
// 1. An Android build made with EXPO_PUBLIC_TRADER_ARRIVAL_ANDROID=off leaves out the
// background location permission and blocks it, so Play's review of that permission does
// not hold the release (src/config.ts, arrivalBuild, greys Me's switch in the same build).
// The iPhone's build is the same either way. The variable reaches this file from an EAS
// profile's `env` (eas.json): "These environment variables will be used to evaluate
// app.config.js locally when you run eas build, and they will also be set on the Expo Build
// builder" (Expo's eas.json page, read 2026-12-14), where Metro inlines EXPO_PUBLIC_
// variables into the bundle (Expo's Environment variables guide, read 2026-12-14).
//
// expo-location's plugin (installed 58.0.22, plugin/build/withLocation.js, read 2026-12-14)
// adds ACCESS_BACKGROUND_LOCATION and RECEIVE_BOOT_COMPLETED for
// `isAndroidBackgroundLocationEnabled`, and FOREGROUND_SERVICE and
// FOREGROUND_SERVICE_LOCATION only for `isAndroidForegroundServiceEnabled`, which app.json
// keeps false and blocks besides: geofencing runs no foreground service.
//
// 2. No iPhone background mode. expo-task-manager's plugin adds UIBackgroundModes "fetch"
// (installed 58.0.15, plugin/build/withTaskManager.js), which this app never uses: region
// monitoring wakes a closed app with neither `fetch` nor `location`. A plugin's Info.plist
// change is made with withInfoPlist (Expo's Config plugins page, "Create iOS plugin with
// withInfoPlist", read 2026-12-14). Its order, from the installed source (read 2026-12-14):
// the prebuild applies the auto plugins, expo-task-manager's among them, after this file's
// (@expo/prebuild-config getPrebuildConfig.js, withLegacyExpoPlugins), and a mod added later
// runs before the ones added earlier (@expo/config-plugins withMod.js: its action, then
// nextMod), so this one runs after the task manager's and has the last word.
import type { ConfigContext, ExpoConfig } from "expo/config";
import { withInfoPlist } from "expo/config-plugins";

const withoutBackgroundModes = (config: ExpoConfig): ExpoConfig =>
  withInfoPlist(config, (c) => {
    const modes = (c.modResults.UIBackgroundModes as string[] | undefined) ?? [];
    const kept = modes.filter((m) => m !== "fetch");
    if (kept.length === 0) delete c.modResults.UIBackgroundModes;
    else c.modResults.UIBackgroundModes = kept;
    return c;
  });

export default ({ config }: ConfigContext): ExpoConfig => {
  const base = withoutBackgroundModes(config as ExpoConfig);
  if (process.env.EXPO_PUBLIC_TRADER_ARRIVAL_ANDROID !== "off") return base;
  const plugins = (base.plugins ?? []).map((plugin) =>
    Array.isArray(plugin) && plugin[0] === "expo-location"
      ? [
          plugin[0],
          {
            ...(plugin[1] as Record<string, unknown>),
            isAndroidBackgroundLocationEnabled: false,
          },
        ]
      : plugin,
  ) as ExpoConfig["plugins"];
  return {
    ...base,
    plugins,
    android: {
      ...base.android,
      blockedPermissions: [
        ...(base.android?.blockedPermissions ?? []),
        "android.permission.ACCESS_BACKGROUND_LOCATION",
      ],
    },
  };
};
