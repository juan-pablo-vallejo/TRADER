#!/bin/sh
# Runs one flow on a booted iOS simulator or Android emulator. Needs the development build
# installed (`pnpm ios`, `pnpm android`), Metro on $TRADER_METRO_PORT (8081) started with
# EXPO_PUBLIC_DEV_IDENTITY=enabled, and `next dev` on $TRADER_API_PORT (3000) serving the
# demo database with TRADER_DEV_IDENTITY=enabled (suite.sh and matrix.sh start that one
# themselves). Never in CI.
# Start Metro plainly: with CI=1 it does not watch files and serves a stale bundle after an
# edit. Use --clear when in doubt.
# The iOS development build: `pnpm ios` (`ios.sh`). On a fresh Android emulator the keyboard's
# stylus tutorial covers a text field and fails the Me flow; once per emulator:
#   adb shell settings put secure stylus_handwriting_enabled 0
# An emulator with a hardware keyboard hides the on-screen one, and with it whatever a real
# phone's keyboard covers; show it, as a phone does:
#   adb shell settings put secure show_ime_with_hard_keyboard 1
#
#   .maestro/run.sh ios <simulator udid> <flow> [fresh|resume] [allow|deny|never] [email] [lands on]
#   .maestro/run.sh android <emulator serial> <flow> [fresh|resume] [allow|deny|never] [email] [lands on]
#
# `fresh` starts the app with nothing kept and signs in (the flow runs parts/sign-in.yaml);
# `resume` leaves the app as the flow before left it. `allow` or `deny` is the location
# permission of a fresh start; `never` starts unasked and fails the flow if the app asks.
# FLOW_ENV, when set, is more `-e NAME=value` words for Maestro, TEST_FLAGS more of
# `maestro test`'s own and MAESTRO_FLAGS more of maestro's, before the command (the
# sweep's, scripts/sweep/cli.mjs).
# FLOW_DEADLINE, when set, is the seconds the flow may take: past them Maestro and all it
# started are stopped and the answer is 124 (bounded.pl). Unset, nothing bounds it here:
# the sweep stops its own calls (scripts/sweep/cli.mjs).
set -eu
platform=$1
device=$2
flow=$3
start=${4:-fresh}
location=${5:-allow}
email=${6:-luis.herrera@demo.invalid}
# What Today shows once signed in: off the clock, unless the server already has this person
# on it (earlier-day.yaml).
lands=${7:-clock-off}
here=$(dirname "$0")
bound=
[ "${FLOW_DEADLINE:-0}" -le 0 ] || bound="$here/bounded.pl $FLOW_DEADLINE"
# A flow named from .maestro, or a whole path (phone.mjs's generated flows).
case $flow in
  /*) file=$flow ;;
  *) file=$here/$flow.yaml ;;
esac
metro=${TRADER_METRO_PORT:-8081}
api=${TRADER_API_PORT:-3000}
link="exp+trader://?__expo_url=http%3A%2F%2Flocalhost%3A$metro&__expo_disable_fab=1&__expo_disable_auto_launch=1&__expo_disable_onboarding=1"

case "$platform" in
  ios)
    # A place to be, so a granted permission has something to read.
    xcrun simctl location "$device" set 41.8240,-71.4128
    # The simulator keeps a permission across a cleared app: say which this run starts
    # with. A refusing run starts unasked, so the flow answers the system's own sheet.
    # The app the flow before left running is stopped first: signed in with stamps on, it
    # asks for the location at its next cycle once the permission is reset, and iOS keeps
    # that unanswered sheet and shows it over this run's launch, reinstalled or not.
    if [ "$start" = fresh ]; then
      xcrun simctl terminate "$device" app.jpteq.trader 2>/dev/null || true
      if [ "$location" = allow ]; then
        xcrun simctl privacy "$device" grant location app.jpteq.trader
      else
        xcrun simctl privacy "$device" reset location app.jpteq.trader
      fi
    fi
    # Maestro's own words for the iOS location permission at launch.
    case "$location" in
      allow) ios_location=inuse ;;
      never) ios_location=unset ;;
      *) ios_location=never ;;
    esac
    # shellcheck disable=SC2086 # FLOW_ENV is a list of `-e NAME=value` words, $bound two or none.
    exec $bound maestro --device "$device" ${MAESTRO_FLAGS:-} test ${TEST_FLAGS:-} -e LAUNCH=maestro -e LOCATION="$location" \
      -e IOS_LOCATION="$ios_location" -e LANDS_ON="$lands" -e METRO="$metro" \
      -e EMAIL="$email" ${FLOW_ENV:-} "$file"
    ;;
  android)
    adb=${ANDROID_HOME:?set ANDROID_HOME}/platform-tools/adb
    # The emulator's own loopback is not the Mac's: forward the bundler and the API. A
    # sweep's lane serves its API on a port of its own while the app, from the bundler
    # every lane shares, asks the device's $TRADER_DEVICE_API_PORT (the host's port when
    # unset); the reverse joins the two.
    "$adb" -s "$device" reverse "tcp:$metro" "tcp:$metro"
    "$adb" -s "$device" reverse "tcp:${TRADER_DEVICE_API_PORT:-$api}" "tcp:$api"
    # The emulator hands a fix only to an app that is already asking: keep them coming
    # for as long as the flow runs.
    (while :; do
      "$adb" -s "$device" emu geo fix -71.4128 41.8240 >/dev/null 2>&1 || true
      sleep 3
    done) &
    fixes=$!
    trap 'kill "$fixes" 2>/dev/null || true' EXIT
    if [ "$start" = fresh ]; then
      "$adb" -s "$device" shell pm clear app.jpteq.trader >/dev/null
      # Notifications granted before launch: the app asks for them as it opens (shift
      # reminders are always on), and the system's question would cover the screen.
      # The permission exists from Android 13; an older Android has no such question.
      "$adb" -s "$device" shell pm grant app.jpteq.trader android.permission.POST_NOTIFICATIONS \
        >/dev/null 2>&1 || true
      if [ "$location" = allow ]; then
        "$adb" -s "$device" shell pm grant app.jpteq.trader android.permission.ACCESS_FINE_LOCATION
        "$adb" -s "$device" shell pm grant app.jpteq.trader android.permission.ACCESS_COARSE_LOCATION
      else
        # A grant made through adb outlives a cleared app: take it back, so the app asks
        # and the flow answers the system's own sheet.
        "$adb" -s "$device" shell pm revoke app.jpteq.trader android.permission.ACCESS_FINE_LOCATION
        "$adb" -s "$device" shell pm revoke app.jpteq.trader android.permission.ACCESS_COARSE_LOCATION
      fi
      "$adb" -s "$device" shell am start -a android.intent.action.VIEW -d "'$link'" >/dev/null
    fi
    # shellcheck disable=SC2086 # FLOW_ENV is a list of `-e NAME=value` words, $bound two or none.
    $bound maestro --device "$device" ${MAESTRO_FLAGS:-} test ${TEST_FLAGS:-} -e LAUNCH=adb -e LOCATION="$location" \
      -e LANDS_ON="$lands" -e METRO="$metro" -e EMAIL="$email" ${FLOW_ENV:-} "$file"
    ;;
  *)
    echo "usage: run.sh ios <udid> <flow> | run.sh android <serial> <flow>" >&2
    exit 64
    ;;
esac
