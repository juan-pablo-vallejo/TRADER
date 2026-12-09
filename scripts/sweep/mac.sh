#!/bin/sh
# This Mac's half of the sweep (`scripts/trader-ws sweep` runs it): the iPhone cells in
# lanes (ios-lanes.mjs), and beside them WebKit's web cells, then sign-in's cells against
# Clerk's development instance, both on port 3000, clear of the lanes' ports. Out:
# <out>/<cell>/. Started again on the same folder, each part goes on where it stopped.
#
#   scripts/sweep/mac.sh <out> [ios|web|signin]...
#
# With no part named, all three. SWEEP_TREE and SWEEP_FINGERPRINT (trader-ws sweep) are the
# run's ids, which every cell's record names. The iPhone cells need the development build on
# a simulator (`pnpm ios`); ios-lanes.mjs copies it to the others.
set -eu
out=${1:?usage: mac.sh <out> [ios|web|signin]...}
shift
[ $# -gt 0 ] || set -- ios web signin
root=$(cd "$(dirname "$0")/../.." && pwd)
rc=0
mkdir -p "$out"

ios=0
browser=
for part in "$@"; do
  case $part in
    ios) ios=1 ;;
    web | signin) browser="$browser $part" ;;
    *)
      echo "mac.sh: no part $part" >&2
      exit 64
      ;;
  esac
done

# The web's parts, one after the other, beside the lanes.
web_pid=
if [ -n "$browser" ]; then
  (
    rc=0
    for part in $browser; do
      case $part in
        web)
          echo "== WebKit's web cells"
          (cd "$root" && pnpm demo --db trader_demo_websweep --reset >/dev/null)
          cd "$root/apps/web"
          SWEEP_OUT=$out SWEEP_BROWSERS=webkit pnpm exec playwright test -c e2e/sweep.config.ts || rc=1
          SWEEP_OUT=$out SWEEP_BROWSERS=webkit SWEEP_PASS=frame \
            pnpm exec playwright test -c e2e/sweep.config.ts || rc=1
          ;;
        signin)
          echo "== sign-in, with Clerk"
          "$root/scripts/staging.sh" sweep-signin "$out" || rc=1
          ;;
      esac
    done
    exit $rc
  ) >"$out/.web.log" 2>&1 &
  web_pid=$!
fi

if [ $ios -eq 1 ]; then
  echo "== the iPhones, in lanes"
  node "$root/scripts/sweep/ios-lanes.mjs" "$out" || rc=1
fi
if [ -n "$web_pid" ]; then
  wait "$web_pid" || rc=1
  tail -n 20 "$out/.web.log"
fi
# The iPhone lanes whole: Maestro's own output goes (lib.sh, maestro_prune).
if [ $ios -eq 1 ] && [ $rc -eq 0 ]; then
  . "$root/apps/mobile/.maestro/lib.sh"
  maestro_prune
fi
exit $rc
