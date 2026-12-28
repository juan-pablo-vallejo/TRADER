#!/bin/sh
# The phone app's flow suite on one device. Every
# flow that writes is followed by a read of the server's own tables. The demo database
# `trader_demo_e2e` is rebuilt first, so a run starts from the same place every time; it is
# a local database made for this and nothing else. The suite starts and stops `next dev`
# itself, because two flows need the API to be unreachable for a while. Metro must already
# be running (see run.sh), and nothing else may hold the API's port (lib.sh). Never in CI.
#
#   .maestro/suite.sh ios <simulator udid>
#   .maestro/suite.sh android <emulator serial>
#
# From the environment, each with its default:
#   SUITE_FLOWS           the flows to run (affected.sh), each section with the sections its
#                         flows rest on, or "all" (the default)
#   EXPO_PUBLIC_CYCLE_MS  the sync cycle Metro was started with (a minute): the stale-window
#                         flow waits two of them
#   FLOW_DEADLINE         the seconds one flow may take (600) before it is stopped (run.sh)
#   SUITE_DEADLINE        the seconds the whole run may take; none when unset
#   SUITE_TIMINGS         the file each flow's seconds are added to
#   SUITE_PICTURES        a folder: the pictures the run's flows took (takeScreenshot, none of
#                         Maestro's own) are copied there as it ends, green or not, each
#                         named by when its flow ran, the flow and the picture. None when unset
#
# A flow that fails after a fresh start is run once more, alone; one that resumes rests on
# what the flow before it left, and is not. A section that fails is named and left, and the
# run goes on with the next, so one run lists every section that failed. The sections share
# one database: a section resting on one that failed may fail for that reason alone.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
if [ -n "${SUITE_DEADLINE:-}" ] && [ -z "${SUITE_BOUNDED:-}" ]; then
  SUITE_BOUNDED=1 exec "$here/bounded.pl" "$SUITE_DEADLINE" "$0" "$@"
fi
platform=$1
device=$2
root=$(cd "$here/../../.." && pwd)
DB=trader_demo_e2e
LUIS=luis.herrera@demo.invalid
ANA=ana.ruiz@demo.invalid
TOM=tom.nguyen@demo.invalid
SAM=sam.carter@demo.invalid
OMAR=omar.haddad@demo.invalid
ELENA=elena.petrov@demo.invalid
MARCUS=marcus.bell@demo.invalid
OFFICE=office@demo.invalid
api_pid=
. "$here/lib.sh"

expect() {
  got=$(sql "$2")
  if [ "$got" != "$3" ]; then
    echo "FAILED: $1: expected '$3', the server holds '$got'" >&2
    exit 1
  fi
  echo "ok: $1"
}
# Airplane mode, which reconnect.yaml turns on, never outlives a run that stopped inside it.
signal_back() {
  [ "$platform" = android ] || return 0
  "${ANDROID_HOME:?set ANDROID_HOME}/platform-tools/adb" -s "$device" \
    shell cmd connectivity airplane-mode disable >/dev/null 2>&1 || true
}
trap 'signal_back; api_down; text_size default' EXIT
# Stopped from outside (bounded.pl, a person): leave as any exit does.
trap 'exit 143' INT TERM HUP
export FLOW_DEADLINE="${FLOW_DEADLINE:-600}"
case $(uname) in
  Darwin) timings=$HOME/Library/Caches/TRADER/suite/timings.tsv ;;
  *) timings=${XDG_CACHE_HOME:-$HOME/.cache}/TRADER/suite/timings.tsv ;;
esac
timings=${SUITE_TIMINGS:-$timings}
mkdir -p "$(dirname "$timings")"
began=$(date +%Y-%m-%d_%H%M%S)
# when, platform, flow, how it started, its answer (124: stopped at the deadline), seconds
timed() {
  flow_began=$(date +%s)
  flow_rc=0
  "$here/run.sh" "$platform" "$device" "$@" || flow_rc=$?
  printf '%s\t%s\t%s\t%s\t%s\t%s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$platform" "$1" \
    "${2:-fresh}" "$flow_rc" "$(($(date +%s) - flow_began))" >>"$timings"
  return "$flow_rc"
}
flow() {
  timed "$@" && return 0
  [ "${2:-fresh}" = fresh ] || return 1
  echo "— $1 failed; once more, alone" >&2
  timed "$@"
}
failed=
# After a section's subshell: a failure is kept, and what it may have left is put right.
section_done() {
  [ "$1" -ne 0 ] || return 0
  failed="$failed [$2]"
  echo "— FAILED: the section of $2; going on with the next" >&2
  signal_back
  api_down
  api_up
}

# Which sections run: one runs when it holds a flow named, and the sections those flows
# rest on run with it. An unknown flow stops the run before anything starts.
for w in ${SUITE_FLOWS:-all}; do
  [ "$w" = all ] || [ -f "$here/$w.yaml" ] || {
    echo "suite.sh: no flow $w" >&2
    exit 64
  }
done
want() {
  case " ${SUITE_FLOWS:-all} " in *" all "*) return 0 ;; esac
  for w in "$@"; do
    case " $SUITE_FLOWS " in *" $w "*) return 0 ;; esac
  done
  return 1
}

events_of() {
  echo "select count(*) from entries e join users u on u.id = e.worker_id
        where u.email = '$1'
          and e.client_timestamp > now() - interval '1 hour'"
}

# The phone's own text size first: a run stopped at the largest (matrix.sh) leaves it there.
text_size default
(cd "$root" && pnpm demo --db $DB --reset >/dev/null)
# What the office would have typed: its number, which the office's WhatsApp button opens a
# chat with, and notes on every jobsite, which the job's sheet shows.
sql "update companies set phone = '(401) 555-0142';
     update jobs set notes = 'Gate code 4411. Park on the street.';"
api_up

if want sign-in-refused sign-in-codes sign-in-spanish sign-in-language smoke not-found; then
set +e
(
set -e
echo "— sign-in: refused, the code step, in Spanish"
flow sign-in-refused fresh allow nobody.invited@demo.invalid
flow sign-in-refused fresh allow 4015550199
expect "an address no company has added bound nobody" \
  "select count(*) from users where identity_subject like 'dev:nobody%' or identity_subject = 'dev:+14015550199'" 0
flow sign-in-codes fresh allow $LUIS
flow sign-in-spanish fresh allow $LUIS
flow sign-in-language fresh allow $LUIS

)
section_done $? "sign-in-refused sign-in-codes sign-in-spanish sign-in-language smoke not-found"
set -e
fi
if want smoke not-found; then
set +e
(
set -e
echo "— smoke"
flow smoke

# A link to a screen the app does not have: the not-found screen, and the way back.
flow not-found

)
section_done $? "smoke not-found"
set -e
fi
if want clock offline-capture deliver; then
set +e
(
set -e
echo "— clock, with a connection"
flow clock
expect "six events, once each" "$(events_of $LUIS)" 6
expect "in the order they were made" \
  "select string_agg(e.type::text, ',' order by e.client_timestamp, e.id)
   from entries e join users u on u.id = e.worker_id
   where u.email = '$LUIS' and e.client_timestamp > now() - interval '1 hour'" \
  "started,ended,started,paused,resumed,ended"
expect "on two jobs" \
  "select count(distinct e.job_id) from entries e
   join users u on u.id = e.worker_id
   where u.email = '$LUIS' and e.client_timestamp > now() - interval '1 hour'" 2
expect "captured with a connection" \
  "select count(*) from entries e join users u on u.id = e.worker_id
   where u.email = '$LUIS' and e.client_timestamp > now() - interval '1 hour'
     and e.captured_offline" 0

expect "with the location, where the permission was granted" \
  "select count(*) > 0 from entries e join users u on u.id = e.worker_id
   where u.email = '$LUIS' and e.client_timestamp > now() - interval '1 hour'
     and e.location_lat is not null" t

)
section_done $? "clock offline-capture deliver"
set -e
fi
if want offline-capture deliver; then
set +e
(
set -e
echo "— capture with the API unreachable, then deliver"
api_down
flow offline-capture resume
# Counted while the API is still down: once it is up, a short cycle (EXPO_PUBLIC_CYCLE_MS)
# delivers before the count.
expect "nothing arrived while it was down" "$(events_of $LUIS)" 6
api_up
flow deliver resume
expect "two more events, once each" "$(events_of $LUIS)" 8
flow deliver resume
expect "a second send adds nothing" "$(events_of $LUIS)" 8

)
section_done $? "offline-capture deliver"
set -e
fi
if want location-denied; then
set +e
(
set -e
echo "— location refused"
flow location-denied fresh deny $OMAR
expect "the entries have no location" \
  "select count(*) || ' ' || count(e.location_lat) from entries e
   join users u on u.id = e.worker_id where u.email = '$OMAR'
     and e.client_timestamp > now() - interval '1 hour'" "2 0"

)
section_done $? "location-denied"
set -e
fi
if want earlier-day; then
set +e
(
set -e
echo "— a session left open from an earlier day"
sql "insert into entries
       (id, company_id, worker_id, job_id, type, client_timestamp, server_timestamp,
        clock_skewed, clock_skew_ms, schema_version, time_set_by_user, captured_offline,
        initiator_user_id)
     select uuidv7(), u.company_id, u.id, j.id, 'started',
       now() - interval '26 hours', now() - interval '26 hours', false, 0, 1, false, false, u.id
     from users u join jobs j on j.company_id = u.company_id
       and j.name = 'Whitmore exterior repaint'
     where u.email = '$ELENA';"
flow earlier-day fresh allow $ELENA clock-working
expect "yesterday's session is closed, by one clock-out" \
  "select count(*) from entries e join users u on u.id = e.worker_id
   where u.email = '$ELENA' and e.type = 'ended'
     and e.client_timestamp > now() - interval '1 hour'" 1

)
section_done $? "earlier-day"
set -e
fi
if want stamps-off; then
set +e
(
set -e
echo "— location stamps off for one person"
# A worker for this flow: an admin's Today has no clock-in.
sql "update users set location_stamps = false, role = 'worker' where email = '$MARCUS';"
flow stamps-off fresh never $MARCUS
expect "two entries, neither with a location, neither flagged for one" \
  "select count(*) || ' ' || count(e.location_lat) || ' '
     || count(*) filter (where 'location' = any (e.flags))
   from entries e join users u on u.id = e.worker_id
   where u.email = '$MARCUS' and e.client_timestamp > now() - interval '1 hour'" "2 0 0"

)
section_done $? "stamps-off"
set -e
fi
# The schedule, enforced: the four sections below rest on it.
if want schedule schedule-none schedule-offered schedule-refused schedule-stale-capture \
  schedule-stale-review sign-in-ended sign-in-again admin-sign-in-ended; then
  sql "update companies set schedule_enforced = true;"
fi
if want schedule schedule-none; then
set +e
(
set -e
echo "— the weekly schedule, enforced"
sql "update companies set schedule_enforced = true;"
shift_now $LUIS
flow schedule
expect "the start locked its shift" \
  "select count(*) from shifts a join users u on u.id = a.user_id
   where u.email = '$LUIS' and a.locked_at is not null" 1
flow schedule-none fresh allow $SAM

)
section_done $? "schedule schedule-none"
set -e
fi
if want schedule-offered schedule-refused; then
set +e
(
set -e
echo "— a start the server refuses"
shift_now $TOM
flow schedule-offered fresh allow $TOM
# The office removes the shift while the phone cannot hear of it: with the API down no
# pull, however short the cycle (EXPO_PUBLIC_CYCLE_MS), takes the offer away before the
# tap. The start waits on the phone, and is sent once the API is back.
api_down
sql "delete from shifts a using users u
     where u.id = a.user_id and u.email = '$TOM' and a.locked_at is null;"
flow schedule-stale-capture resume
api_up
flow schedule-refused resume
expect "nothing was written" "$(events_of $TOM)" 0

)
section_done $? "schedule-offered schedule-refused"
set -e
fi
if want schedule-offered schedule-stale-capture schedule-stale-review; then
set +e
(
set -e
echo "— a schedule changed while the phone was offline"
shift_now $ANA
flow schedule-offered fresh allow $ANA
api_down
sql "delete from shifts a using users u
     where u.id = a.user_id and u.email = '$ANA' and a.locked_at is null;"
# Long enough that the phone's last word from the API is stale (clock.ts): two of its sync
# cycles and 15 s, from the cycle Metro was started with (EXPO_PUBLIC_CYCLE_MS, which this
# run must be given too; a minute when unset, as in the app). What it captures now says it
# was captured offline.
cycle=${EXPO_PUBLIC_CYCLE_MS:-60000}
case $cycle in '' | *[!0-9]*) cycle=60000 ;; esac
[ "$cycle" -ge 5000 ] && [ "$cycle" -le 60000 ] || cycle=60000
sleep $((2 * cycle / 1000 + 15))
flow schedule-stale-capture resume
api_up
flow schedule-stale-review resume
expect "the start is stored, flagged as unscheduled" \
  "select count(*) from entries e
   join users u on u.id = e.worker_id
   where u.email = '$ANA' and e.captured_offline and 'unscheduled' = any (e.flags)" 1

)
section_done $? "schedule-offered schedule-stale-capture schedule-stale-review"
set -e
fi
if want sign-in-ended sign-in-again admin-sign-in-ended; then
set +e
(
set -e
echo "— a sign-in the server refuses, and the way back in"
# A worker for this section alone, with a shift now.
ENDED=ended.signin@demo.invalid
sql "insert into users (company_id, name, role, email)
     select company_id, 'Ended Sign-in', 'worker', '$ENDED' from users
     where email = '$OFFICE';"
shift_now $ENDED
flow schedule-offered fresh allow $ENDED
# Their start waits on the phone, and they are deactivated before the server hears of it.
api_down
flow schedule-stale-capture resume
sql "update users set deactivated_at = now() where email = '$ENDED';"
api_up
flow sign-in-ended resume
expect "nothing is written for a sign-in the server refuses" "$(events_of $ENDED)" 0
sql "update users set deactivated_at = null where email = '$ENDED';"
flow sign-in-again resume allow $ENDED clock-working
expect "the start that waited arrived, once" "$(events_of $ENDED)" 1
# An admin's screens have no chip and say it themselves. An admin of this section's own: the
# demo's signs in to the sections after it.
ENDED_ADMIN=ended.admin@demo.invalid
sql "insert into users (company_id, name, role, email)
     select company_id, 'Ended Admin', 'admin', '$ENDED_ADMIN' from users
     where email = '$OFFICE';"
FLOW_ENV="-e STEP=in" "$here/run.sh" "$platform" "$device" \
  admin-sign-in-ended fresh allow $ENDED_ADMIN admin-today
sql "update users set deactivated_at = now() where email = '$ENDED_ADMIN';"
FLOW_ENV="-e STEP=ended" "$here/run.sh" "$platform" "$device" \
  admin-sign-in-ended resume allow $ENDED_ADMIN admin-today
# The same with a shift's form open: what was chosen in it outlasts the sign-in.
sql "update users set deactivated_at = null where email = '$ENDED_ADMIN';
     delete from shifts a using users u, companies c
     where u.id = a.user_id and c.id = u.company_id and u.email = '$SAM'
       and a.work_date = (now() at time zone c.timezone)::date and a.locked_at is null;"
FLOW_ENV="-e STEP=form" "$here/run.sh" "$platform" "$device" \
  admin-sign-in-ended resume allow $ENDED_ADMIN admin-today
sql "update users set deactivated_at = now() where email = '$ENDED_ADMIN';"
FLOW_ENV="-e STEP=held" "$here/run.sh" "$platform" "$device" \
  admin-sign-in-ended resume allow $ENDED_ADMIN admin-today
sql "update users set deactivated_at = null where email = '$ENDED_ADMIN';"
FLOW_ENV="-e STEP=again" "$here/run.sh" "$platform" "$device" \
  admin-sign-in-ended resume allow $ENDED_ADMIN add-sheet
expect "the shift chosen before the sign-in ended is saved once, after it" \
  "select count(*) from shifts a
   join users u on u.id = a.user_id join companies c on c.id = u.company_id
   join jobs j on j.id = a.job_id
   where u.email = '$SAM' and j.name = 'Harbor View unit 4B'
     and a.work_date = (now() at time zone c.timezone)::date" 1

)
section_done $? "sign-in-ended sign-in-again admin-sign-in-ended"
set -e
fi
if want admin-today; then
set +e
(
set -e
echo "— the admin's Today: a late person, their sheet, and back"
# A worker for this section alone, whose shift began an hour ago.
LATE=late.worker@demo.invalid
sql "insert into users (company_id, name, role, email)
     select company_id, 'Late Worker', 'worker', '$LATE' from users
     where email = '$OFFICE';"
shift_now $LATE
flow admin-today fresh allow $OFFICE admin-today
expect "a shift form opened and closed added nothing" \
  "select count(*) from shifts a join users u on u.id = a.user_id
   where u.email = '$LATE'" 1
sql "delete from shifts a using users u where u.id = a.user_id and u.email = '$LATE';
     update users set deactivated_at = now() where email = '$LATE';"

)
section_done $? "admin-today"
set -e
fi
if want crew; then
set +e
(
set -e
echo "— the Crew tab, as the admin"
sql "delete from shifts a using users u, companies c
     where u.id = a.user_id and c.id = u.company_id and u.email = '$SAM'
       and a.work_date = (now() at time zone c.timezone)::date and a.locked_at is null;"
flow crew fresh allow $OFFICE admin-today
expect "the shift the admin added is on the server, today, on that jobsite" \
  "select count(*) from shifts a
   join users u on u.id = a.user_id join companies c on c.id = u.company_id
   join jobs j on j.id = a.job_id
   where u.email = '$SAM' and j.name = 'Harbor View unit 4B'
     and a.work_date = (now() at time zone c.timezone)::date" 1

)
section_done $? "crew"
set -e
fi
if want admin-schedule; then
set +e
(
set -e
echo "— the admin's five tabs and Schedule, in English then Spanish"
# Marcus is the demo's second admin, and admins never clock: a worker for this section, as
# for stamps-off, so it stands alone too.
sql "update users set role = 'worker' where email = '$MARCUS';"
for lang in en es; do
  # Each round its own job, so the flow finds this round's shift by it: a shift a clock-in
  # has locked is never removed, so the round before's stays on today, ended early.
  # The flow is given its name's first word: FLOW_ENV is split on spaces.
  case $lang in
    en) job='Greenfield hallway repaint' ;;
    *) job='Harbor View unit 4B' ;;
  esac
  first=${job%% *}
  # Sam's week starts empty of what a run before added, and so does Marcus's, who is given
  # Sam's shift on another day.
  sql "delete from shifts a using users u, companies c
       where u.id = a.user_id and c.id = u.company_id and u.email = '$SAM'
         and a.work_date between date_trunc('week', now() at time zone c.timezone)::date
           and date_trunc('week', now() at time zone c.timezone)::date + 6
         and a.locked_at is null;
       delete from shifts a using users u, companies c
       where u.id = a.user_id and c.id = u.company_id and u.email = '$MARCUS'
         and a.work_date between date_trunc('week', now() at time zone c.timezone)::date
           and date_trunc('week', now() at time zone c.timezone)::date + 6
         and a.locked_at is null;"
  # Marcus clocked in on a shift of today's from this minute to two hours on, as a phone's
  # clock-in locks it: the shift is created unlocked, the start is stored, and the lock
  # names it. A session still open from the round before is closed first. Under way, so
  # the sheet offers to end it now, a minute or more after the clock-in.
  shift=$(sql "select uuidv7()")
  start=$(sql "select uuidv7()")
  sql "insert into entries
         (id, company_id, worker_id, job_id, type, client_timestamp, server_timestamp,
          clock_skewed, clock_skew_ms, schema_version, time_set_by_user, captured_offline,
          initiator_user_id)
       select uuidv7(), l.company_id, l.worker_id, l.job_id, 'ended',
              now() - interval '1 second', now() - interval '1 second', false, 0, 1, false,
              false, l.worker_id
       from (select e.* from entries e join users u on u.id = e.worker_id
             where u.email = '$MARCUS' and e.type <> 'voided'
             order by e.client_timestamp desc, e.id desc limit 1) l
       where l.type in ('started', 'resumed', 'paused');
       insert into shifts (id, company_id, user_id, job_id, work_date, expected_start,
                           expected_end)
       select '$shift', u.company_id, u.id, j.id, l.t::date, l.t::time,
              case when l.t::time >= time '21:59' then time '23:59'
                   else (l.t + interval '2 hours')::time end
       from users u
       join companies c on c.id = u.company_id
       join jobs j on j.company_id = c.id and j.name = '$job'
       cross join lateral (select date_trunc('minute', now() at time zone c.timezone) as t) l
       where u.email = '$MARCUS';
       insert into entries
         (id, company_id, worker_id, job_id, type, client_timestamp, server_timestamp,
          clock_skewed, clock_skew_ms, schema_version, time_set_by_user, captured_offline,
          initiator_user_id)
       select '$start', a.company_id, a.user_id, a.job_id, 'started', now(), now(), false,
              0, 1, false, false, a.user_id
       from shifts a where a.id = '$shift';
       update shifts set locked_at = now(), locked_by_event_id = '$start'
       where id = '$shift';"
  planned=$(sql "select expected_end from shifts where id = '$shift'")
  # Run straight, not by `flow`: an assignment before a shell function is not passed on.
  FLOW_ENV="-e LANG=$lang -e JOB=$first" "$here/run.sh" "$platform" "$device" \
    admin-schedule fresh allow $OFFICE admin-today
  expect "($lang) Sam's shift was given to Marcus on another job off today, removed, and is back there" \
    "select count(*) from shifts a
     join users u on u.id = a.user_id join companies c on c.id = u.company_id
     join jobs j on j.id = a.job_id
     where u.email = '$MARCUS' and j.name = 'Whitmore exterior repaint'
       and a.work_date between date_trunc('week', now() at time zone c.timezone)::date
         and date_trunc('week', now() at time zone c.timezone)::date + 6
       and a.work_date <> (now() at time zone c.timezone)::date" 1
  expect "($lang) moved to the next week and back, it is one shift, and none is left there" \
    "select count(*) from shifts a
     join users u on u.id = a.user_id join companies c on c.id = u.company_id
     where u.email = '$MARCUS'
       and a.work_date > date_trunc('week', now() at time zone c.timezone)::date + 6" 0
  expect "($lang) Marcus's started shift now ends earlier, still locked by his clock-in" \
    "select count(*) from shifts
     where id = '$shift' and locked_by_event_id = '$start'
       and expected_end < '$planned'" 1
done

)
section_done $? "admin-schedule"
set -e
fi
if want admin-invoices; then
set +e
(
set -e
echo "— Invoices on the admin's phone, in English then Spanish"
for lang in en es; do
  # A new invoice each round, issued as the office issues it (the number is the series'
  # next, so it is the list's newest row) and never emailed: Not sent.
  sql "with i as (
         insert into invoices (company_id, customer_id, job_id, currency, tax_cents)
         select j.company_id, j.customer_id, j.id, 'USD', 3640 from jobs j
         where j.name = 'Harbor View unit 4B'
         returning id, company_id)
       insert into invoice_line_items (company_id, invoice_id, currency, position,
                                       description, quantity, unit, unit_price_cents,
                                       amount_cents)
       select company_id, id, 'USD', 1, 'Interior repaint', 8, 'h', 6500, 52000 from i;
       update invoices set issued_at = now(),
              issued_by_user_id = (select id from users where email = '$OFFICE')
       where issued_at is null;"
  FLOW_ENV="-e LANG=$lang -e STEP=pay" "$here/run.sh" "$platform" "$device" \
    admin-invoices fresh allow $OFFICE admin-today
  newest="(select id from invoices where number is not null order by number desc limit 1)"
  expect "($lang) the phone's payment is the office's: 100.00 in cash, the day before today" \
    "select count(*) from invoice_payments p join companies c on c.id = p.company_id
     where p.invoice_id = $newest and p.amount_cents = 10000 and p.method = 'cash'
       and p.paid_on = (now() at time zone c.timezone)::date - 1" 1
  expect "($lang) the email is on record, failed: this server has no mail service" \
    "select outcome || ' ' || failure || ' ' || recipient from invoice_sends
     where invoice_id = $newest" "failed mail_not_configured manager@harborview.invalid"
  # A send that went, as a mail service would have recorded it: Not sent goes.
  sql "insert into invoice_sends (id, company_id, invoice_id, recipient, outcome,
                                  provider_message_id, sent_by_user_id)
       select uuidv7(), i.company_id, i.id, 'manager@harborview.invalid', 'sent',
              'e2e', (select id from users where email = '$OFFICE')
       from invoices i where i.id = $newest;"
  FLOW_ENV="-e LANG=$lang -e STEP=sent" "$here/run.sh" "$platform" "$device" \
    admin-invoices resume
done

)
section_done $? "admin-invoices"
set -e
fi
if want biometric biometric-largest-text not-now-twice social biometric-key-set \
  biometric-key-refused; then
set +e
(
set -e
echo "— Face ID or fingerprint, Google and Apple"
flow biometric fresh allow $LUIS
# At the phone's largest text size, and back to the default after.
text_size largest
flow biometric-largest-text fresh allow $TOM
text_size default
# A worker for this flow alone, with a shift now, so Today has a Clock in to press.
TWICE=not.now@demo.invalid
sql "insert into users (company_id, name, role, email)
     select company_id, 'Not Now', 'worker', '$TWICE' from users
     where email = '$OFFICE';"
shift_now $TWICE
flow not-now-twice fresh allow $TWICE
expect "two presses on Not now clock nobody in" "$(events_of $TWICE)" 0
flow social fresh allow $LUIS
flow biometric-key-set fresh allow $OMAR
sql "update users set deactivated_at = now() where email = '$OMAR';"
flow biometric-key-refused resume
# The office changed the sign-in address of the person whose key this phone holds: the key
# is older than the change, so a sign-in by it is refused and the key goes.
flow biometric-key-set fresh allow $ELENA
sql "insert into address_changes (company_id, user_id, field, old_value, new_value, changed_by_user_id)
     select p.company_id, p.id, 'email', p.email, 'elena.moved@demo.invalid', o.id
     from users p join users o on o.email = '$OFFICE' where p.email = '$ELENA';"
flow biometric-key-refused resume

# By number: every demo person is bound to their email by now, so one is invited by number
# alone, as the office would, and the number binds them.
)
section_done $? "biometric biometric-largest-text not-now-twice social biometric-key-set biometric-key-refused"
set -e
fi
if want sign-in-number add-email; then
set +e
(
set -e
echo "— sign-in by number"
sql "insert into users (company_id, name, role, sign_in_phone)
     select company_id, 'Number Sign-in', 'worker', '+14015550109' from users
     where email = '$OFFICE';"
flow sign-in-number fresh allow 4015550109
expect "the number bound the person invited by it" \
  "select identity_subject from users where name = 'Number Sign-in'" "dev:+14015550109"

)
section_done $? "sign-in-number add-email"
set -e
fi
if want add-email; then
set +e
(
set -e
echo "— an email added by its person, proved by a code"
flow add-email resume
expect "the email is the person's, recorded as their own change" \
  "select u.email || ' ' || (a.changed_by_user_id = u.id) from users u
     join address_changes a on a.user_id = u.id where u.name = 'Number Sign-in'" \
  "number.added@demo.invalid true"

)
section_done $? "add-email"
set -e
fi

if want arrival-switch arrival-offer; then
set +e
(
set -e
echo "— the clock by notification"
# A place for the job shift_now uses, a kilometre from where run.sh puts the phone, and a
# shift now. At the phone's own place the offer would come as the switch goes on, and the
# next one, on arriving, only ten minutes later (sync/arrival.ts, AGAIN_MS).
sql "update jobs set location_lat = 41.8340, location_lng = -71.4128,
       location_radius_m = 250, location_source = 'pasted', located_at = now()
     where name = 'Whitmore exterior repaint';"
shift_now $TOM
# Off until an admin turns it on (People's switch, here by its column): the app, left
# running, learns of it by its next pull.
FLOW_ENV="-e OFFICE=off" flow arrival-switch fresh allow $TOM
sql "update users set arrival_offer = true where email = '$TOM';"
FLOW_ENV="-e OFFICE=on" flow arrival-switch resume allow $TOM
# Arriving needs Face ID or a fingerprint matched while the system's sheet shows. On a
# simulator it is done here, by what its Features menu posts: a face enrolled, then a match
# every two seconds, which does nothing while no sheet shows. On the emulator a person does
# it, so the flow runs only when named.
case " ${SUITE_FLOWS:-} " in
  *" arrival-offer "*)
    if [ "$platform" = ios ]; then
      face() { xcrun simctl spawn "$device" notifyutil "$@" >/dev/null 2>&1 || true; }
      enrolled=com.apple.BiometricKit.enrollmentChanged
      face -s $enrolled 1 -p $enrolled
      (while sleep 2; do face -p com.apple.BiometricKit_Sim.pearl.match; done) &
      matching=$!
      trap 'kill "$matching" 2>/dev/null; face -s $enrolled 0 -p $enrolled' EXIT
    fi
    FLOW_ENV="-e LAT=41.8340 -e LNG=-71.4128" flow arrival-offer resume
    expect "one clock-in, made at the tap, not at the arrival" \
      "select count(*) || ' ' || bool_and(not e.time_set_by_user) from entries e
       join users u on u.id = e.worker_id where u.email = '$TOM'
         and e.type = 'started' and e.client_timestamp > now() - interval '10 minutes'" "1 true"
    ;;
esac
# The location refused: the page says it stays off and offers the phone's settings. After
# arrival-offer the person is still on the clock.
case " ${SUITE_FLOWS:-} " in *" arrival-offer "*) lands=clock-working ;; *) lands= ;; esac
FLOW_ENV="-e OFFICE=refuse" flow arrival-switch fresh deny $TOM $lands

)
section_done $? "arrival-switch arrival-offer"
set -e
fi

# Only where the proof holds: an emulator can lose its network and an iPhone simulator
# cannot, and under a cycle shorter than the app's own minute the timer would send the
# entry whether or not the listener heard anything.
if want reconnect; then
set +e
(
set -e
minute=${EXPO_PUBLIC_CYCLE_MS:-60000}
case $minute in '' | *[!0-9]*) minute=60000 ;; esac
if [ "$platform" = android ] && [ "$minute" -ge 60000 ]; then
  echo "— the network's return sends what waited for it"
  # A job is chosen from the list here, which an enforced schedule takes away.
  sql "update companies set schedule_enforced = false;"
  had=$(sql "$(events_of $LUIS)")
  flow reconnect fresh allow $LUIS
  expect "the clock-in arrived, once" "$(events_of $LUIS)" $((had + 1))
else
  echo "— the network's return: not run here (Android alone, under a 60 s cycle)"
fi
)
section_done $? "reconnect"
set -e
fi

# Maestro keeps a run at tests/<when>/<flow>/takeScreenshot/<picture>.png.
if [ -n "${SUITE_PICTURES:-}" ]; then
  mkdir -p "$SUITE_PICTURES"
  find "$HOME/.maestro/tests" -path '*/takeScreenshot/*.png' | while IFS= read -r picture; do
    from=${picture#"$HOME/.maestro/tests/"}
    when=${from%%/*}
    # Not an earlier run's, which one that failed leaves there.
    expr "$when" \>= "$began" >/dev/null || continue
    from=${from#*/}
    cp "$picture" "$SUITE_PICTURES/$when-${from%%/*}-${picture##*/}"
  done
  echo "pictures: $SUITE_PICTURES"
fi
if [ -n "$failed" ]; then
  echo "FAILED on $platform, the sections of:$failed" >&2
  exit 1
fi
maestro_prune
echo "${SUITE_FLOWS:-all} flows green on $platform"
