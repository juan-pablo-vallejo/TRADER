#!/bin/sh
# The layout sweep (sweep/) on each device given, at each text size, in English then
# Spanish: every screen and state, its picture and its view tree saved after each step, for
# scripts/sweep/check.mjs and for a person to look at. A cell (a device, a text size, a
# language) is scripts/sweep/phone.mjs's, which runs sweep/flows.json flow by flow, records
# each in the cell's cell.json, and goes on where a stopped run left off. Some steps run in
# a few cells alone, which flows.json names (`cells`, and a step's `on`): the states that are
# no screen of their own, on the smallest phone at the largest text in Spanish and on the
# ordinary one at the default size in English. Another cell is whole without them. Metro must be
# running (see run.sh) and nothing else may hold the API's ports. Never in CI.
#
#   .maestro/matrix.sh ios <simulator udid>...
#   .maestro/matrix.sh android <emulator serial>...
#
# From the environment, each with its default:
#   MATRIX_TEXT        the text sizes, of default, mid and largest ("default largest")
#   MATRIX_LANG        the languages ("en es")
#   MATRIX_STEPS       the steps a batch's change can break (affected.sh), or "all" (the
#                      default): the flows that hold them run, whole. One that runs in a few
#                      cells alone needs one of them among the devices, texts and languages
#   TRADER_API_PORT    the port the phone asks (3000); the API itself runs 1000 above it,
#                      behind phone.mjs's proxy. Metro's EXPO_PUBLIC_API_URL must name it
#   TRADER_API_DIR     the folder the API runs from (apps/web; lib.sh says why)
#   TRADER_METRO_PORT  Metro's port (8081)
#   TRADER_SWEEP_DB    the demo database (trader_demo_sweep), a copy of the template
#   TRADER_SWEEP_OUT   where runs land (~/Library/Caches/TRADER/sweep)
#   TRADER_SWEEP_TREE  the run's folder: the app's fingerprint (trader-ws sweep), else the
#                      commit, "-dirty" when the tree has changes, or in a copy with no
#                      history the time of the run
#   SWEEP_TREE         the whole tree's id, which each cell's record names (trader-ws sweep)
#   SWEEP_FINGERPRINT  the app's fingerprint, the template's key (trader-ws sweep)
#   SWEEP_PROFILE      the device's name in its cells (the simulator's name, or the
#                      emulator's AVD, lowercased, each run of other characters a hyphen)
#
# Out: $TRADER_SWEEP_OUT/<run>/<platform>-<profile>-<text>-<language>/: <step>.png and
# .json, then <step>-2, -3… for each stop of the scroll to the screen's foot (above the
# default text), each step's log, calls.tsv (each call's seconds) and cell.json.
set -eu
platform=$1
shift
here=$(cd "$(dirname "$0")" && pwd)
root=$(cd "$here/../../.." && pwd)
DB=${TRADER_SWEEP_DB:-trader_demo_sweep}
api_pid=
device=
. "$here/lib.sh"

if [ -n "${TRADER_SWEEP_TREE:-}" ]; then
  tree=$TRADER_SWEEP_TREE
elif tree=$(git -C "$root" rev-parse --short HEAD 2>/dev/null); then
  [ -z "$(git -C "$root" status --porcelain)" ] || tree="$tree-dirty"
else
  tree=run-$(date +%Y%m%d-%H%M)
fi
out=${TRADER_SWEEP_OUT:-$HOME/Library/Caches/TRADER/sweep}/$tree
export SWEEP_TREE=${SWEEP_TREE:-$tree} SWEEP_FINGERPRINT=${SWEEP_FINGERPRINT:-$tree}
# The API runs 1000 above the phone's port (phone.mjs); stopped when the run ends.
api_port=$((${TRADER_API_PORT:-3000} + 1000))
trap 'api_down; [ -z "$device" ] || text_size default' EXIT

# The device's name in its cells.
profile() {
  if [ -n "${SWEEP_PROFILE:-}" ]; then
    name=$SWEEP_PROFILE
  elif [ "$platform" = ios ]; then
    name=$(xcrun simctl list devices -j | node -e '
      const all = JSON.parse(require("node:fs").readFileSync(0, "utf8")).devices;
      const d = Object.values(all).flat().find((d) => d.udid === process.argv[1]);
      console.log(d ? d.name : process.argv[1]);' "$device")
  else
    name=$("${ANDROID_HOME:?set ANDROID_HOME}/platform-tools/adb" -s "$device" emu avd name |
      head -n 1 | tr -d '\r')
  fi
  echo "$name" | tr '[:upper:]' '[:lower:]' | sed 's/[^a-z0-9][^a-z0-9]*/-/g; s/^-//; s/-$//'
}

rc=0
for device in "$@"; do
  name=$(profile)
  # From the default, whatever a stopped run left.
  text_size default
  for text in ${MATRIX_TEXT:-default largest}; do
    text_size "$text"
    for lang in ${MATRIX_LANG:-en es}; do
      node "$root/scripts/sweep/phone.mjs" "$out/$platform-$name-$text-$lang" \
        --platform "$platform" --device "$device" --text "$text" --lang "$lang" \
        --profile "$name" || rc=1
    done
  done
  text_size default
done
echo "out: $out"
exit $rc
