#!/bin/sh
# What suite.sh and matrix.sh share: the database's answers, the API started and stopped,
# the phone's text size, and a shift around now. Sourced, with `root`, `DB`, `platform` and
# `device` set by the caller.
#
# The API listens on $TRADER_API_PORT (3000) and runs from $TRADER_API_DIR (apps/web). Two
# runs side by side each need their own of both: `next dev` locks the folder it runs in, so
# a second one is a copy of apps/web. The phone reaches the port its bundler was started
# with (EXPO_PUBLIC_API_URL, src/config.ts).
api_port=${TRADER_API_PORT:-3000}
api_dir=${TRADER_API_DIR:-$root/apps/web}

# One statement's answer, as the database's own superuser, through Postgres' client over
# loopback and not through `docker compose exec`: the account that runs this on the
# workstation has no Docker. `.env` names the role, in the three lines compose reads.
pg() { sed -n "s/^$1=//p" "$root/.env" | tail -n 1; }
sql() { sql_on "$DB" "$1"; }
# The same on a database named: the template, or the server's own `postgres`.
sql_on() {
  PGPASSWORD=$(pg POSTGRES_PASSWORD) psql -h 127.0.0.1 -U "$(pg POSTGRES_USER)" -d "$1" \
    -At -v ON_ERROR_STOP=1 -f - <<SQL
$2
SQL
}

# The sweep's demo is built once into a template and copied for each flow: `pnpm demo`
# takes ten seconds, a copy under one. The template's comment is its key (the day, as the
# demo's dates are today's, and whatever the caller adds, as the app's fingerprint); a
# template of another key is built again. <shared> is SQL every copy starts with.
tpl=${TRADER_SWEEP_TPL:-trader_demo_tpl}
tpl_build() { # <key> <shared>
  key="$(date +%F) $1"
  # Lanes side by side share the template: one builds it while the others wait. A build
  # takes seconds: a lock two minutes old was left by a run that was stopped.
  lock=${TMPDIR:-/tmp}/trader-$tpl.lock
  until mkdir "$lock" 2>/dev/null; do
    find "$lock" -maxdepth 0 -mmin +2 -exec rmdir {} \; 2>/dev/null || true
    sleep 1
  done
  have=$(sql_on postgres "select shobj_description(oid, 'pg_database') from pg_database
                          where datname = '$tpl';")
  if [ "$have" != "$key" ]; then
    (cd "$root" && pnpm demo --db "$tpl" --reset >/dev/null 2>&1) &&
      sql_on "$tpl" "$2" >/dev/null &&
      sql_on postgres "comment on database $tpl is '$key';" >/dev/null ||
      { rmdir "$lock"; echo "tpl_build: the template was not built" >&2; return 1; }
  fi
  rmdir "$lock"
}
# Maestro keeps every run's log and pictures (~/.maestro/tests) and, on a Mac, each
# xcodebuild's output under $TMPDIR; nothing here reads them back. Ten days of runs wrote
# 156 GB. A suite or a sweep's half that ends whole deletes them all; a run that failed
# leaves its own for whoever reads them, until the next whole run.
maestro_prune() {
  rm -rf "$HOME/.maestro/tests"
  find "${TMPDIR:-/tmp}" -maxdepth 1 -name 'maestro_xctestrunner_xcodebuild_output*' \
    -exec rm -rf {} + 2>/dev/null || true
}
# $DB replaced by a copy of the template. A running API keeps going: its pool drops the
# clients the drop ended and connects again (packages/db/src/client.ts).
db_reset() {
  sql_on postgres "set client_min_messages = warning;
                   drop database if exists $DB with (force);
                   create database $DB template $tpl;" >/dev/null
}

# More `NAME=value` words, when given, are the API's environment too (matrix.sh's
# TRADER_SYNC_MODE). Next's own binary, not `pnpm exec`, which checks the install first and
# in a copy of apps/web sets out to install it again.
api_up() {
  # No key of Google's and no mail service: a flow asks Google nothing and what it sends
  # reaches nobody, whatever this machine's .env holds.
  (cd "$api_dir" && exec env POSTGRES_DB="$DB" DATABASE_URL= TRADER_DEV_IDENTITY=enabled \
    GOOGLE_MAPS_KEY= RESEND_API_KEY= MAIL_FROM= "$@" \
    ./node_modules/.bin/next dev --webpack -H 127.0.0.1 -p "$api_port" \
    >"${TMPDIR:-/tmp}/trader-e2e-api-$api_port.log" 2>&1) &
  api_pid=$!
  # Kept beside its log: suite.sh runs a section in a subshell, and the shell that stops
  # the API is then not the one that started it.
  echo "$api_pid" >"${TMPDIR:-/tmp}/trader-e2e-api-$api_port.pid"
  n=0
  until curl -fs -o /dev/null "http://localhost:$api_port/api/ready"; do
    n=$((n + 1))
    [ "$n" -lt 90 ] || { echo "the API did not start" >&2; exit 1; }
    sleep 1
  done
  # `next dev` compiles a route on its first request, and the API's took longer than the
  # phone's 25 s deadline on a request (src/api.ts): compiled here, before any flow asks.
  curl -s -o /dev/null --max-time 120 \
    "http://localhost:$api_port/api/trpc/status.get?input=%7B%22json%22%3A%7B%22protocolVersion%22%3A1%2C%22platform%22%3A%22ios%22%2C%22build%22%3A1%7D%7D"
}
# The processes listening on a port: `ss` where there is one (the workstation's lsof sees
# no listener of the job account's), else lsof (this Mac).
port_pids() {
  if command -v ss >/dev/null 2>&1; then
    ss -ltnpH "sport = :$1" 2>/dev/null | sed -n 's/.*pid=\([0-9]*\).*/\1/p' | sort -u
  else
    lsof -ti "tcp:$1" -sTCP:LISTEN 2>/dev/null || true
  fi
}
api_down() {
  # This shell's own, and the one kept by whichever shell started it last, when that id is
  # still a `next dev` (an id is used again once its process has gone).
  kept=$(cat "${TMPDIR:-/tmp}/trader-e2e-api-$api_port.pid" 2>/dev/null || true)
  case $(ps -o command= -p "${kept:-0}" 2>/dev/null) in *next*) ;; *) kept= ;; esac
  for p in ${api_pid:-} $kept; do
    kill "$p" 2>/dev/null || true
    wait "$p" 2>/dev/null || true
  done
  api_pid=
  rm -f "${TMPDIR:-/tmp}/trader-e2e-api-$api_port.pid"
  # `next dev` leaves a child holding the port, and its parent starts another when only the
  # child is killed: the holder's whole process group goes, when it is not this shell's
  # (scripts/sweep/phone.mjs starts the API in a group of its own).
  own=$(ps -o pgid= -p $$ | tr -d ' ')
  for p in $(port_pids "$api_port"); do
    g=$(ps -o pgid= -p "$p" | tr -d ' ')
    if [ -n "$g" ] && [ "$g" != "$own" ]; then kill -- "-$g" 2>/dev/null || true; fi
    kill "$p" 2>/dev/null || true
  done
}

# The phone's text size: `default`, `mid` or `largest`. `mid` is the first size the app
# lays out as large (src/layout.ts, 1.3 times): Android's font scale of 1.3, and on iOS the
# largest size before the accessibility ones. `largest` is iOS's largest accessibility size
# and Android's 2.0. The category names are simctl's own (`xcrun simctl ui`, read
# 2026-11-27). The callers' traps put the default back if a flow fails at another.
text_size() {
  case "$platform:$1" in
    ios:default) xcrun simctl ui "$device" content_size large ;;
    ios:mid) xcrun simctl ui "$device" content_size extra-extra-extra-large ;;
    ios:largest) xcrun simctl ui "$device" content_size accessibility-extra-extra-extra-large ;;
    android:*)
      case "$1" in
        default) scale=1.0 ;;
        mid) scale=1.3 ;;
        largest) scale=2.0 ;;
        *) echo "text_size: default, mid or largest, not $1" >&2; return 64 ;;
      esac
      "${ANDROID_HOME:?set ANDROID_HOME}/platform-tools/adb" -s "$device" shell settings put system font_scale "$scale"
      ;;
    *) echo "text_size: default, mid or largest, not $1" >&2; return 64 ;;
  esac
}

# A shift for one person on the demo's first job, around now on the company's clock.
shift_now() {
  sql "insert into shifts
         (company_id, user_id, job_id, work_date, expected_start, expected_end)
       select u.company_id, u.id, j.id, l.t::date,
         case when l.t::time < time '01:00' then time '00:00'
              else (l.t - interval '1 hour')::time end,
         case when l.t::time >= time '21:59' then time '23:59'
              else (l.t + interval '2 hours')::time end
       from users u
       join companies c on c.id = u.company_id
       join jobs j on j.company_id = c.id and j.name = 'Whitmore exterior repaint'
       cross join lateral (select date_trunc('minute', now() at time zone c.timezone) as t) l
       where u.email = '$1';"
}
