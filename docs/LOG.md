# TRADER: log

What has left `docs/TASKS.md`, newest first. The Markdown commit that closes a batch moves
each finished item here as one line: the commit that finished it, its bold title, and the
batch's "Seen" lines. No session loads this file, and nothing here decides; git holds the dates.

## Finished items

`main`'s history begins at `3d2d4b3`; the log before it is
`archive/pre-simplify:docs/LOG.md`.

- `b84e49c` **A shift's person and job** Seen at `51296e7`: the server's rules in tests that failed first (five on the API, one on the database's trigger, which migration 0004 changed); the office's two browser tests on this Mac, a shift given to another job and one given to another person, each read back in its panel and undone; `admin-schedule` on the iPhone 17 simulator (iOS 26.2) and on the workstation's Android emulator, in English and Spanish, where Sam's shift is given to Marcus on another job on another day, removed and brought back with Undo, and the server's table then holds it as Marcus's on that job. Not seen: the panel and the sheet as pictures at 390 and 1280, and a refusal on either screen.
- `68d8919` **Sign in remembers the address** Seen at `5a03ffd`: the office's sign-in suite against Clerk's development instance on this Mac, 7 passed, its Spanish form at 390 among them; the phone's whole suite green on the iPhone 17 simulator (iOS 26.2) and on the workstation's Android emulator, in it sign-in refused, the code step, Spanish with the kept address offered and a different one asked for, and sign-in by number, where the kept number is offered, one press sends its code, and "Use a different number or email" takes it off the phone. Not seen: the office's kept address in a browser (its rule has unit tests alone), Face ID leading on a phone that holds a key as a picture, and the phone's new-code line.
- `76ea229` **Places for the clock** Seen on staging at `79089a1`, as the suite's admin: the job "Test" saved with a typed address and no location answers "Found: 1 Sabin St, Providence, RI 02903, USA" with the pin's link and the coordinates in the field; staging's database holds it located by Google, with its place's id, at 250 m. The same job saved with the address "Test" answers that the address was not found. `packages/api/test/jobs/places.test.ts`, 21 passed. Not seen: an approximate match on staging.
- `3a04022` **The words** Seen: the owner's "I approve the words" and his word to flip the flag; staging at `f54c3aa` serves the privacy policy and the terms in English and Spanish with no draft note.
- `3a04022` **Google's key** Seen: `GOOGLE_MAPS_KEY` set for Production on `trader-staging`, by name; a typed address located on staging, as above.
- `3a04022` **Clerk's development redirect** Seen: the owner's word that it is all set. Not seen: the redirect list itself; a Google or Apple sign-in on a build. Still to do after the walk passes: remove `trader://sso-callback`.
- `51a6db4` **Staging's look outruns its limit** Seen against staging at `6f757b3`, as the suite's admin: with the 30-minute limit alone, exit 1 after 1802 s, 61 pictures; with the action limits, exit 0 after 973 s, 266 pictures, 18 listed as missed. The misses are three entries at three widths in two languages: a shift's panel, the Undo toast and Hours' day panel. Staging holds no shift and no hours. Not seen: those three entries on staging.
- `11a3142` **Admins never clock** Seen: each new test failing first for its reason, the wrong-clock test among them (`db58e9a`); on the iPhone 17 simulator the admin's three new sections green in both languages; on the workstation's emulator all flows green, 26 checks, on `11a3142`'s tree less the browser suite's new test. Not seen: a real phone.
- `567f14b` **The worker's office** Seen: the office's browser suite, 33 of 33, its worker asking only for `me`, `sync.pull` and `status.get` and writing nothing (`ed3a341`'s tree); the worker's five catalogue entries in the office's sixteen sweep cells, Chromium at six widths and WebKit at two, English and Spanish, 0 faults; its Today in Spanish at 390 and its Week in English at 1280, in pictures; staging's smoke test at `6f757b3`, 5 passed, a worker landing on their Today under three tabs. Not seen: a worker's office on staging in a picture.
- `567f14b` **Copy last week against a role change** Seen: `shift-commit.test.ts`, "both answer and neither waits on the other forever", in `pnpm check:fast`, green.
- `567f14b` **A correction can put an admin on the clock** Seen: `correct.test.ts` and `correct-commit.test.ts`, a set that leaves an admin's session open refused as `admin_session_open`, in `pnpm check:fast`, green.
- `d9750a4` **One sentence in LICENSE** Seen: the commit changes `LICENSE` alone, with the owner's sentence as his other session relayed it.
- `155c9a9` **Polish: public and sign-in** Seen on staging at 390, 768 and 1280 in English and Spanish by `scripts/staging.sh look` (`4da4057`): the homepage and Get the app; Sign in, Privacy and Terms in English. The sign-in suite against Clerk's development instance, 7 passed at tree `543374a`. With its font held back 1.5 s the homepage's headline keeps its lines at 390, 768 and 1280 in both languages, layout shift 0.000, in Chromium on a Mac. Not seen: the headline on an Android phone.
- `155c9a9` **Polish: the office** Seen on staging at 390, 768 and 1280 in English and Spanish by `scripts/staging.sh look` (`4da4057`, `155c9a9`): Today, Schedule, Hours, Jobs, Customers, Invoices, People, Settings, a job, an invoice, and People's and Customers' panels; staging's smoke test, 5 passed at both commits. Seen locally (tree `e91d9dd`): Hours' one mark with a count at 390, 768 and 1280 in both languages; the office suite, 30 passed. Not seen on staging: Hours' mark, since staging holds no hours; Schedule's shift panel and its Undo toast.
- `155c9a9` **Polish: the phone** Seen: the iPhone flows green on the iPhone 17 simulator and every flow green on Android (trees `af5bc17`, `147c8f3`); Crew, Today on a break and an empty Week in the sweep's pictures; the WhatsApp button at the largest text on an empty Week and on an admin's Today. Not seen on a device: a keyboard's focus ring, a pressed frame, the Saved mark's announcement, the email row on Me, the crashed-screen fallback. The sweep's admin flow on the iPhone SE at the largest text does not run through.
- `f92d4df` **Polish: shared pieces** Seen on staging at 390, 768 and 1280 in English and Spanish by `scripts/staging.sh look` (`4da4057`): the shell, its command menu and its keys, each band's fact on Schedule, People, Invoices and an invoice. The office suite, 30 passed (tree `e91d9dd`). Not built: a new row's fade.
- `702e44f` **Office look, run 2: what its review left** Seen locally at 390, 768 and 1280 in English and Spanish by `pnpm --filter @trader/web look` (`702e44f`): Jobs, Customers, Invoices, People, Settings, a job, an invoice, their panels, add forms, empty and first-load states, Home, Get the app, Privacy, Terms and sign-in's frame. Seen at `702e44f`: `pnpm e2e:local` 24 passed (its draft step failed twice on cold compiles after edits, then passed alone twice and in the whole run); the sign-in suite against Clerk's development instance, 7 passed. Seen on staging at `702e44f` as the suite's admin, check, Audit and the deploy green: Jobs at 1280 with its Edit header for a screen reader only, a job's badge beside its title and "Personal" in Spanish, Customers' cards at 390 with one underline. Decided by the owner: the hero's one action is WhatsApp, Email a link under it; Jobs' Edit header read by a screen reader only; a person's two links on a line each at 390; the homepage's facts one to a row below 768. Not seen: Jobs' addresses at 1280 in Spanish still take up to four lines; "Proyectos completados" takes two lines at 768; keyboard order by hand.
- `a8f8b0a` **Office look, run 1: what its review left** Seen locally at 390 and 1280 in English and Spanish by `pnpm --filter @trader/web look` (`7fa8e42`, `8c79241`): Today, its empty company, Schedule, its copy dialog and shift panel, Hours, its export and day panel, the command menu, the open menu and the 404. Seen at `a8f8b0a` at 1280 in Spanish on the demo's last week: every "sin conexión" on one line in five flagged days of 122 px; Hours' failed load said under the band at 390 and 1280. Seen on staging at `a8f8b0a` as the suite's admin: Schedule's pressed View pair level with Show, "Today" under the day, one add control in every cell; Today's "Quién y dónde"; Hours' zone by name. Decided by the owner and not built: a first load that fails keeps the header to the logo and Search; below 768 Schedule's View stands above Show, and in Spanish its two actions each take a row. Not seen: the band's held fact and Schedule's early head on a slow first load, in a picture; keyboard order by hand.
- `619c786` **The iPhone asks for location before anyone signs in** Seen on the iPhone 17 simulator (iOS 26.2): `stamps-off` red after flows that leave the app signed in; with the fix, clock then `stamps-off` green with no reboot between; a clean install left on sign-in for 45 seconds shows no sheet and logs no request.
- `8fff008` **The office suite's invoice test fails at the weekend** Seen on a Saturday, on a rebuilt database: the test as it was before, red at "a job waiting for its invoice"; this one green, and green again on the database that run left.
- `659a5c8` **A sync the phone slept through is reported as a failure** Seen: its test red before (thrown_Error) and green after; every flow green on Android at tree `209de87`; the eight flows that touch the sync path green on the iPhone 17 simulator (iOS 26.2) at tree `9cbbd0b`.
- `3d592ca` **Sign-in calls Clerk's limit a lost connection** Seen: the sign-in suite against Clerk's development instance, 7 passed at tree `a1dec95`; staging's deploy and smoke test green at this commit. Not seen: a real 429 from Clerk.
- `3d592ca` **The message to D'Sierra** Seen: the owner's word that D'Sierra permits all 18 photos, the house number 65 beside the door and the area line as they are, and that customers write to the number the page already holds; staging's homepage at this commit links WhatsApp to that number.

## Archived branches and worktrees

Taken off this Mac. Each is a tip and what keeps it on `origin`: an `archive/` tag, or `main`.

- Kept by a tag of its own name: branch and worktree `office-looks` `f5e4234`, branch
  `o9-step-red` `977177b`, branch `stage-3-material-corrections` `0b44711`, worktree
  `stage1` `48de2d1`.
- Kept by `main`: worktree `b725` `b725d1c`.
- Kept by `archive/pre-consolidation`, 46 branches: `rules-follow-the-list` `b39a55b`,
  `tasks-one-list` `e136c6e`, `o9b-rows-home` `051402a`, `o9-log` `a8843b7`,
  `o8-restore-reconcile` `9de4dec`, `o3-staging-from-main` `558e8c0`, `dns-inspect-docs`
  `e2a8e4c`, `o0-record` `3ff90cf`, `e2e-readiness-read` `41dd540`, `main-autonomy-policy`
  `50f714a`, `e2e-fail-closed` `a07225b`, `overhaul-toolbox` `039e3c9`,
  `overhaul-reliability` `c3ccfd4`, `p1-safeguards` `fa5c024`, `p1-staging-promotion`
  `d20480e`, `p1-policy-update` `3af7c07`, `automation-foundation` `5255b3e`,
  `r5-phone-token` `6ddd413`, `r7-invoice-email` `4b525af`, `r7-invoice-pdf-email`
  `deab99c`, `r5-phone-sign-in` `f2b530e`, `r5-field-time-tracking` `b22bb40`,
  `r4-field-app-skeleton` `f470cd9`, `edge-protection` `e66e8e9`, `r7-payments-csv`
  `ad23e20`, `r6-invoices` `54f59ed`, `d01-developer-console` `a8bd664`,
  `payroll-hours-csv` `af513e9`, `a01-overview-navigation` `0d66f06`,
  `s6-weekly-schedule-screen` `015d37d`, `s5-copy-last-week` `a5ad2c0`,
  `s4-clock-in-eligibility` `ab75440`, `s3-shift-writers` `47322cc`, `s2-schedule-schema`
  `ab1954d`, `r01-mandate` `70b297a`, `s1-schedule-eligibility` `fc8b3da`,
  `a03-schedule-documents` `a0c61a2`, `staging-closure-record` `8ca7aa5`,
  `staging-preview-tick` `60e393a`, `staging-preview-acceptance` `17dfed9`,
  `staging-preview-branch` `a16ddbd`, `staging-autonomy` `908016c`,
  `production-path-staging` `56f13dc`, `design-figma` `31de565`, `demo-fixture` `91f3974`,
  `stage-3-kill-switch-and-reporting` `779894f`.
