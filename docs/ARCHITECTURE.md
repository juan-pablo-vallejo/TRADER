# TRADER: architecture

How TRADER is built and released. It is one of the four documents that decide. It describes
the target: where the code differs, the code is wrong.

## People and roles

- Two roles: **worker** (the phone; in the office their own Today, Week and Me, read only)
  and **admin** (the office; on the phone its Today, Schedule, Invoices and Crew). An admin
  never clocks and is never scheduled.
- One login per person, by office invitation, on their mobile number, their email, or both.
  Sign-in is a texted or emailed code; or Google, for a person whose invitation carries
  that address, and Apple on an iPhone; after a code, a passkey in the office and Face ID
  or fingerprint in the phone app, and a lost one falls back to a code. No passwords and no
  sign-up: a login exists only because the office made it. An admin changes a worker's
  email and sign-in number; the person is then signed out and starts clean, their Face ID
  or fingerprint key stops working, and the change is kept on record. An admin's own are
  the owner's to change. No passkeys in the phone app.
- A login belongs to exactly one company. New people start as workers; making an admin is a
  deliberate act.
- Worker can: see own week, clock in / switch / out on own shift, be offered the clock by
  the phone on reaching or leaving a scheduled jobsite, see own hours, and add an
  email to a login that has none, proved by a code sent to it. A worker's name and sign-in
  addresses are the office's.
- Worker cannot: see anyone else's hours or schedule, or change a recorded entry.
- Admin can: everything in the office, for their company only; on the phone, see today's
  crew and the week, message them on WhatsApp, add, move, remove or end a shift, set a
  jobsite's location, read an invoice, email it and record a payment.
- Nobody, admin included, rewrites a recorded entry or an issued invoice. A fix is a new
  correcting entry; a wrong invoice is voided and reissued.

## System

```
Phone app (Expo)                Office (browser)
SQLite + outbox                       |
      \  push entries,                |
       \ pull snapshot                |
        +--> Next.js on Vercel <------+
             office screens + tRPC API
                     |
               Postgres (Neon)

Beside it:  Clerk (sign-in)
            Resend (invoice and invitation email)
            Sentry (errors: office, API, phone)
            Google Geocoding (a jobsite's location from its address, asked by the server)
```

**Stack**

- TypeScript everywhere, one pnpm monorepo.
- Phone: Expo / React Native, local SQLite.
- Office and API: Next.js on Vercel. The API is tRPC, served by the web app.
- Database: Postgres. Docker locally, Neon deployed. Drizzle for schema and migrations.
- Clerk for sign-in, Resend for invoice and invitation email, Sentry for errors, EAS for
  phone builds.

**Four folders**

- `apps/mobile`: the phone app
- `apps/web`: the office and the API's host
- `packages/api`: the API, one folder per domain
- `packages/db`: schema, migrations, seed

**Thirteen tables**

`companies` · `users` · `customers` · `jobs` · `shifts` · `entries` · `invoices` ·
`invoice_line_items` · `invoice_counters` · `invoice_payments` · `invoice_sends` ·
`invitation_sends` · `address_changes`

**Six invariants**

1. An entry is never edited or deleted; the database refuses it. A fix is a new entry
   pointing at the old one.
2. The phone creates each entry's id. Sending it twice changes nothing.
3. The phone's time is the entry's time. The server flags a suspicious time and never
   rewrites it.
4. Hours are computed from entries, never stored.
5. Every row belongs to one company, and Postgres enforces it. Production has two: D'Sierra
   and Demo. The server checks its database role before it first serves and refuses to
   serve if that role could get around the wall.
6. Money is whole cents. An issued invoice never changes, and invoice numbers have no gaps.

**Sync in three lines**

- A tap writes to the phone's own database first. No network on that path. A notification
  never writes: it opens the same tap.
- Push: oldest first. The server answers each record accepted, duplicate or rejected.
- Pull: the worker's own entries, shifts and jobs.

**The phone's contract.** A released build is used for weeks, so what it sends and reads
only grows. On a procedure the phone calls (`PHONE_PROCEDURES`): never remove, rename or
retype a field, add a required input, narrow an input or change a default; a new output
field is fine, a new enum value only where every supported build ignores it. A sync payload
version is frozen once shipped; a change is a new version beside it, upcast on the server.
Anything else waits until `TRADER_MIN_BUILD_*` has passed every build that relied on the
old shape. `packages/api/test/contract` holds the snapshot, and each kept build's calls and
the shape of the answers it reads.

**Two screens, one record.** An admin's save says what its form saw. What another screen has
changed since stops it: nothing is written, and the form shows what is stored (`core/seen.ts`).

**Measured.** Every call writes one timing line (`trader_call`: path, milliseconds,
statements) to the server's log, and answers it as `Server-Timing` with an `x-request-id`
everywhere but production. Each phone procedure and hot office read has an exact statement
budget (`packages/api/test/core/budgets.test.ts`).

**Names left as they are.** Where a stored or sent name differs from the word on screen, it
is mapped here and nowhere else.

| Screen word                            | Wire                                                   | Database                                                |
| -------------------------------------- | ------------------------------------------------------ | ------------------------------------------------------- |
| entry                                  | record kind `labor_event`                              | `entries`                                               |
| a person; the worker on an entry       | `people.*`; `workerId`                                 | `users`; `entries.worker_id`                            |
| Hours                                  | router `labor`                                         | none: worked out from `entries`                         |
| Today (office), Crew (phone)           | `overview.today`                                       | none                                                    |
| sign-in address: email, sign-in number | `setEmail`, `setSignInPhone`                           | `users.email`, `users.sign_in_phone`, `address_changes` |
| a shift's start; its person            | `expectedStart`; `userId`                              | `shifts.expected_start`; `shifts.user_id`               |
| a shift that will not move             | refusal `schedule` (its issues: an overlap among them) | none                                                    |
| started                                | `shifts[].locked`; refusal `started`                   | `locked_at`, `locked_by_event_id`                       |
| an invoice's line                      | `lines`                                                | `invoice_line_items`                                    |
| Break started, Break ended             | `paused`, `resumed`                                    | the same                                                |
| entered by hand                        | `timeSetByUser`, flag `user_timed`                     | `time_set_by_user`                                      |
| the Demo company's refusal             | `company_closed`                                       | `companies.demo`                                        |
| the clock by notification, on or off   | `arrivalOffer`; `people.setArrival`                    | `users.arrival_offer`                                   |

**Schema rule.** Free to change. Once production's database exists, a migration that drops or
rewrites data needs the owner's OK (`CLAUDE.md`, Stop and ask).

**Migrating a live database** (once production's database exists). A migration runs before
the new code serves, and installed phones stay for weeks: a migration only adds, and a
removal waits for a later release. All pending migrations run in one transaction, so each
starts `SET LOCAL lock_timeout = '3s'`, an index is never built CONCURRENTLY, and a new
CHECK or foreign key is added NOT VALID in one release and validated in the next. A trigger
on an append-only or invoice table is never disabled. Squawk reads every new migration.

**Pool.** An instance's pool holds at least twice the batch limit. On Vercel it is attached
with `attachDatabasePool`, and idle clients close after 5 s.

**In place of a rate limiter in the database:** one rate-limit rule in Vercel's firewall on
`/api`, set in the dashboard, no code. Its numbers are in `README.md`, "Make production
exist". An office page's first read makes the same calls from the page's own path, outside
that rule: a visitor not signed in reaches no database there, and a signed-in person's page
costs what those calls would under `/api`.

## Environments

Three, sharing nothing but two things. Sentry has one project per app (`trader-web`,
`trader-phone`), shared by staging and production and told apart by environment. The
office's sign-in suite runs on this Mac against Clerk's development instance, which staging
also uses.

**Local: writing and testing code**

- The working copy, Postgres in Docker, the dev sign-in (no Clerk), a simulator build of the
  phone app.
- Tests, seed and demo run here and nowhere else. Local never connects to a deployed
  database.
- Two machines. The Mac writes the code and is the only machine that commits and pushes.
  The Ubuntu workstation is compute: it gets the working tree from the Mac over SSH and
  runs what the Mac sends, which is the checks, Postgres in Docker, Android debug builds
  and the Android phone flows.
- Android's builds and phone flows run on the workstation alone; when it does not answer,
  the Mac does the work and Android waits.
- The phone's device matrix, for the layout sweep (`scripts/sweep/cells.json`): the iPhone
  SE, 17 and 17 Pro Max simulators on the Mac; on the workstation four emulators: 360 points
  wide, the Moto g04s's 720×1612 at 280 dpi, 1080×2400, and 320 points wide; each at the
  default and the largest text, in both languages, and one iPhone and one emulator at the
  text size between (`mid`). Android 7 (API 24, the app's floor) runs only when named. The
  sweep's steps run in flows of their own (`apps/mobile/.maestro/sweep/flows.json`), each from a
  copy of one demo template, so a flow fails and is retried alone; a state no cell draws in a
  way of its own is a step of the cells it names (`on`). Cells run in lanes, each with its own
  API, database and folder; a run is named by the app's fingerprint (the tree less the sweep's
  harness, the tests, `.claude/` and Markdown) and goes on where it stopped. The whole
  matrix runs once a release, and a release is opened only on a tree
  with a clean whole run recorded; a batch sweeps the flows that hold the steps its change
  can break, on the iPhone SE at the largest text (`apps/mobile/.maestro/affected.sh`).
  The owner's own Moto g04s and iPhone are the walk's.
- The workstation holds no credential of TRADER's or of this Mac's: no GitHub sign-in, no
  signing key, no staging key, no vendor sign-in, no Expo token, and no keystore but
  Android's debug one. Its admin account holds one sign-in, Claude's, for the owner's other
  projects. Everything it serves listens on its own loopback, and the Mac reaches it
  through SSH.
- What the Mac sends runs there as an account with neither sudo nor Docker and no sign-in
  at all, and reaches that Postgres over loopback.
- For TRADER, Claude Code runs on the Mac alone and sends the workstation commands.

**Staging: proving a change before release**

- Runs `main`. A green push deploys by itself: migrate, deploy, ready check, smoke test. A
  push of only `apps/mobile/` and Markdown deploys nothing.
- Vercel project `trader-staging`, Neon project `Trader-staging`, Clerk development
  instance, a preview build of the phone app.
- Fictional data only. It is Claude's: reset, reseed or break it without asking.
- The owner signs in there as himself, an admin of staging's company, by texted code; the
  machine signs in by single-use ticket.

**Production: the crew**

- Runs `production`. Every release the owner merges deploys by itself, through the same job.
- Vercel project `trader-production`, at the addresses the MVP names ("Addresses",
  `docs/TASKS.md`).
- A Neon project of its own, Clerk production instance, TestFlight and Play internal
  builds.
- Two companies: D'Sierra and Demo. The owner's alone.

**Keys**

- Staging keys: a git-ignored `.env.staging` on the Mac, plus GitHub's `staging`
  environment. Claude uses them through `scripts/staging.sh` and does not read them.
- Production keys: the vendor's dashboard, plus GitHub's `production` environment, which
  hands its secrets only to runs on the `production` branch. Never kept in a file on the
  Mac.
- The vendor sign-ins on the Mac are the owner's and reach the whole account (`CLAUDE.md`,
  The owner's sign-ins).
- The workstation: none of these. Its `.env` holds the password of its own local Postgres,
  made there, and nothing else.

## Branches and release

Two permanent branches: `main` is Claude's, `production` is the owner's. Any other branch is
temporary.

**`main`**

- Work lands on it by a direct push.
- `check` runs on every push, one of Markdown alone too: the jobs `static`, `build` and
  `test` side by side, and `check` green only when all three are. Staging deploys only a
  green commit. A red `main` is fixed before anything else.
- Before a push, `pnpm check:fast` checks what changed; CI's `check` is the whole check.
- GitHub blocks force-push and deletion.

**`production`** (GitHub rulesets)

- Cannot be deleted. Cannot be force-pushed. Nobody is exempt, the owner included.
- Changes only through a pull request, and only a commit whose `check` passed.
- An ordinary merge is refused. Only the repository admin's bypass on the pull request gets
  through.

**A release** is a pull request into `production` from `release`, a branch that holds the
commit of `main` that was audited, so work on `main` goes on meanwhile. Only the owner merges it,
with the admin bypass, in the browser: that is the approval and the migration gate. The
merge deploys by itself. The steps, and how to undo one, are in `README.md`.

**Claude and `production`**

- GitHub refuses it every ordinary road: push, force-push, deletion, a normal merge. The one
  door is the admin bypass, and it is the owner's. Claude signs in to GitHub as the owner,
  so `.claude/hooks/guard.mjs` also refuses that flag.
- Claude holds no production key in a file. What keeps it out of the vendors' production
  is `CLAUDE.md` ("The owner's sign-ins"), not the vendor; `.claude/settings.json`'s
  production blocks return before the `production` branch is created.
- Two programs read a command before those rules have to. `.githooks/pre-push` refuses a
  push to `production`; a push to `main` of a change to the office's sign-in with no green
  Clerk suite; a push to the branch an open release would ship;
  and a push that holds a secret. `.claude/hooks/guard.mjs` refuses what `CLAUDE.md` says
  never to run and the vendor commands that hand out a credential, however the command is
  wrapped, and puts to the owner an edit that could weaken a protection: its own list says which.
  Both read text and are tripwires; the lock is GitHub's ruleset and the owner's bypass.
