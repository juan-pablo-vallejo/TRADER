# TRADER: working in this repository

What TRADER is: the MVP's one sentence, at the top of `docs/TASKS.md`. One owner, Juan Pablo,
with Claude Code doing the building. Four documents decide, and a decision counts once it is
written in one of them: `docs/TASKS.md` (the MVP and the open work), `docs/ARCHITECTURE.md`
(how it is built and released), `README.md` (how it is run) and this file. Where the code
disagrees with them, the code is wrong: fix it, or stop and ask.

## The loop

1. Take what the owner asked for; the next open item of `docs/TASKS.md` waits for his word.
2. Build it, with the tests that defend it. Run targeted tests while working.
3. Commit once per finished feature or fix: code, tests, needed documentation and the
   item's removal from `docs/TASKS.md` together. No checkpoint, progress or
   documentation-only commit for work just done.
4. `pnpm check:fast` green, never piped, then push straight to `main`. CI runs the whole
   check, and staging deploys only when it is green.
5. Watch CI in the background and carry on. A red `main` is fixed before the next push.
6. Look at what changed where a person would see it. A defect seen on staging is first
   reproduced as a failing local test.

Done means `check` green on `main`, deployed to staging where it deploys, seen working.

- Opus 5.6 at high effort plans, builds and reviews. Subagents go one level deep.
- A major plan, its acceptance criteria written in it, gets one approval and runs to them.
- When they pass, stop: no scoring, further review, search for work or unasked improvement.
- A failed criterion gets one corrective pass and one retest, then goes to the owner.
- What is green on the same tree is not run again. CI and the pre-push hook always run.
- A review cut off at its turn limit is resumed once. Still partial, nothing needing it is pushed.

## Stop and ask the owner only for

- money or a new service
- a key you don't hold, or creating, rotating or widening one
- a change to the MVP (top of `docs/TASKS.md`) or to the six invariants (`docs/ARCHITECTURE.md`)
- anything on Apple, Google or legal text, except the Android SDK's licences
  (`sdkmanager --licenses`), which you accept
- a migration that drops or rewrites data, once production's database exists

Everything else, decide, and say why in the commit message.

## Never

- merge into `production`, push to it, or use an admin bypass (`--admin`)
- push to a branch that an open pull request into `production` releases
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
through them, and change development and staging with them when the task calls for it.
`.claude/settings.json` blocks none of them until the production blocks return, before the
`production` branch is created.

## Rules

1. Scope is the MVP. Nothing outside it is built without the owner's word.
2. The six invariants are never weakened.
3. `main` stays green. Verify in proportion to the change: `pnpm check:fast` before a push;
   `scripts/trader-ws check` (the whole check) only when a change crosses packages in a way
   CI would be slow to tell. A change to auth, tenant isolation, money, sync or a data
   migration gets one `batch-reviewer` pass before its push. Skills hold the rest: `verify`,
   `backend-change`, `interface-change`, and `release` for the full suites, once a release.
4. The clock and sync path gets failure tests: a dropped response, a duplicate send, a wrong
   clock. Everything else gets ordinary tests.
5. Every screen exists in English and Spanish. Spanish addresses the reader as tú. An
   invoice to a customer is in English.
6. Versions, prices and platform rules are looked up, never recalled. A looked-up fact keeps
   its source and day read, "(Apple's page, read 2026-11-18)": a document's or comment's only date.
7. The commit message says what changed and why, and a line starting "Seen" says what was seen
   working (`release-facts.sh` gathers them). Signed, no trailers. A decision's date and reason
   live there; documents and comments say what is.
8. In `docs/TASKS.md` an item is known by its bold title. A finished item is deleted in the
   commit that finishes it. A finding outside the task is mentioned to the owner, not
   added as an item, unless it is a defect that would be lost.
9. Update a document when behavior, interfaces, setup or architecture changes, not for
   every change. No new documents: `README.md`, `CLAUDE.md`, `docs/ARCHITECTURE.md` and
   `docs/TASKS.md` decide; `docs/LOG.md` is closed history. `documents.test.ts` holds them
   to the code and to their caps.

## Working without waiting

- Independent reads, searches, checks and workstation runs start together, in one message.
- A sweep, a suite or a CI watch runs in the background while the next step is prepared.
- A search across many files goes to an Explore agent.
- Files go through Read, Grep and Edit: an inline `python3`, `cat >` or `sed -i` waits on a prompt.

## Staging is yours

Fictional data only. Reset, reseed or break it without asking. Its keys are in
`.env.staging`, which git ignores. `scripts/staging.sh` uses them without showing them; its
header lists what it does. Local development never connects to a deployed database.
