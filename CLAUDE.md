# TRADER: working in this repository

What TRADER is: the MVP's one sentence, at the top of `docs/TASKS.md`. One owner, Juan Pablo,
with Claude Code doing the building. Four documents decide, and a decision counts once it is
written in one of them: `docs/TASKS.md` (the MVP and the open work), `docs/ARCHITECTURE.md`
(how it is built and released), `README.md` (how it is run) and this file. Where the code
disagrees with them, the code is wrong: fix it, or stop and ask.

## The loop

1. Read `docs/TASKS.md`. Take the top open item.
2. Build it. Run `pnpm check:fast` until green, never piped.
3. Commit locally, each tree green as rule 3 says. A finding rides along as rule 8 says.
4. Push a batch: the related items together, once, straight to `main`, its tip checked as
   rule 3 says. Never push to find out: a defect seen on staging is first reproduced as a
   failing local test.
5. Watch `check` and the staging deploy in the background (`gh run watch <id> --exit-status`),
   carry on with the next item, and read the result before the next push. Red: fix it
   before anything else, and push nothing else while `main` is red.
6. See it working: the office on staging in a browser, the phone as the `verify` skill
   says. Collect everything wrong; one follow-up push at most.
7. Finish the batch with one commit of Markdown alone, pushed alone. It moves the batch's
   items from `docs/TASKS.md` to the top of `docs/LOG.md`, one line each: the commit that
   finished it, its bold title and the batch's "Seen" lines, not reworded. Its message holds
   those "Seen" lines (what was seen, where, at which commit) and the reviewers' running total.

Done means `check` green on `main`, deployed to staging where the batch deploys, seen working.

## Stop and ask the owner only for

- money or a new service
- a key you don't hold
- a change to the MVP (top of `docs/TASKS.md`) or to the six invariants (`docs/ARCHITECTURE.md`)
- anything on Apple, Google or legal text, except the Android SDK's licences
  (`sdkmanager --licenses`), which you accept
- a migration that drops or rewrites data, once production's database exists

Everything else, decide, and say why in the commit message.

## Never

- merge into `production`, push to it, or use an admin bypass (`--admin`)
- push to `main` while a pull request into `production` is open
- touch a production key, dashboard, resource or store account
- route around a block in `.claude/settings.json` or `.claude/hooks/guard.mjs`: if a
  blocked tool is the only way to do the task, stop and ask
- read the owner's mail, drive or calendar
- put a credential on the workstation (no sign-in, token, key or `.env` of this Mac's),
  or run there through SSH what either of them blocks here
- commit a secret: this repository is public

## The owner's sign-ins

The vendor CLIs, plugins and connectors here (Vercel, Neon, Clerk, Expo, Sentry) are the
owner's and reach the whole account, production included once it exists. Read and inspect
through them; change staging only with its own keys (Staging is yours); Sentry is read-only.
`.claude/settings.json` blocks none of them until the production blocks return, before the
`production` branch is created.

## Rules

1. Scope is the MVP. Nothing outside it is built without the owner's word.
2. The six invariants are never weakened.
3. `main` stays green. Every pushed tip has one command green on its exact tree,
   `scripts/trader-ws check` (`--local` on this Mac); the pre-push hook refuses it otherwise,
   and a workstation green counts only for the tree it checked. Each commit before it runs
   `pnpm check:fast` (what changed since `origin/main`). Markdown alone needs neither. What
   else a batch runs depends on what it changes, and a skill says it: `verify` (the office's
   sign-in, the phone's flows, comments alone), `backend-change` (the server and the sync
   path), `interface-change` (what a person sees) and `release` (the full suites, the
   whole sweep and the screens' review, once, before a release's merge).
4. The clock and sync path gets failure tests: a dropped response, a duplicate send, a wrong
   clock. Everything else gets ordinary tests.
5. Every screen exists in English and Spanish. Spanish addresses the reader as tú. An
   invoice to a customer is in English.
6. Versions, prices and platform rules are looked up, never recalled. A looked-up fact keeps
   its source and day read, "(Apple's page, read 2026-11-18)": a document's or comment's only date.
7. Commits are as large as the work needs; the message says what changed and why. Signed, no
   trailers. A decision's date and reason, whose word it was and what it replaced live in
   the message alone; documents and comments say what is, and why where it explains a rule.
8. In `docs/TASKS.md` an item is known by its bold title, never a number; never reorder or add
   scope. A finished item leaves for `docs/LOG.md` in step 7's commit. A finding becomes, in the
   same push, an item at the end of Claude's part, a comment beside its code, or nothing.
9. Five documents and no more: `README.md`, `CLAUDE.md`, `docs/ARCHITECTURE.md`,
   `docs/TASKS.md` and `docs/LOG.md`, which records, decides nothing and is loaded by nothing.
   A gotcha that will bite again is a comment beside its code. `documents.test.ts` in
   `packages/api` holds the documents to the code, to each other, to rule 6 and to their caps.

## Working without waiting

- Independent reads, searches and workstation runs start together, in one message.
- A sweep, a suite or a CI watch runs in the background while the next step is prepared.
- A search across many files goes to an Explore agent.
- Files go through Read, Grep and Edit: an inline `python3`, `cat >` or `sed -i` waits on a prompt.

## Staging is yours

Fictional data only. Reset, reseed or break it without asking. Its keys are in
`.env.staging`, which git ignores. `scripts/staging.sh` uses them without showing them; its
header lists what it does. Local development never connects to a deployed database.
