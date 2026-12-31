---
name: interface-change
description: The lifecycle for a TRADER batch that changes what a person sees or touches, in the office (apps/web/src/app) or on the phone (apps/mobile/src/app, ui, i18n, theme.ts) - build on the tokens, look at 390 and 1280 in both languages, the phone on the iPhone and on Android when its code is touched; the rendered screens a release changes are reviewed once, before its merge, by the release skill. Use for every such batch.
---

# An interface batch

Runs inline: a forked skill cannot start agents. `docs/TASKS.md` and `CLAUDE.md` decide what
is built and when to stop and ask; this carries out rule 3's sentence on interface batches.
The method and its reviewer (the `frontend-excellence` skill, the `visual-qa` agent) are the
owner's, kept outside this repository. TRADER's own tokens and rules come first.

Three layouts (`apps/web/src/app`, one route group each):

- **Public**, `(public)`: `/`, D'Sierra's homepage, and `/get`, `/privacy`, `/terms` as they
  are written. No menu, nothing of Clerk loaded.
- **Sign-in**, `(auth)`: `/sign-in`, the office's own one-field form on D'Sierra's brand,
  beside their navy. Locally it is a 404 under the development identity, and `/dev-signin`
  stands in for it; its frame can be seen on a server started with no Clerk keys and no
  development identity, and the real thing under `scripts/staging.sh local serve`.
  `/signed-out`, where a session that ended leads, and someone no company has added.
- **Office**, `(office)`: Today (`/today`, where a signed-in person lands), Schedule
  (`/schedule`), Hours (`/hours`), Jobs (`/jobs`) with Customers (`/customers`) as the title
  beside it, Invoices (`/invoices`, and one invoice at `/invoices/<id>`), People (`/people`),
  and Settings (`/settings`) behind the person's name in the header. A worker who signs in
  sees their own Today, Week (`/week`) and Me (`/settings`).

1. **What.** The list's item and its Done when. A screen being redesigned gets a screenshot
   at 390 and 1280 before the change; for any other, git and staging hold the before.
2. **Demo data.** `pnpm demo --reset` (never export a long `TMPDIR` for it: tsx's socket
   path breaks). Screens that commit rows nothing can delete (a correcting entry on Hours,
   an issued invoice, a payment, a sent invoice) are exercised only in `trader_demo`, and
   the demo is reset after.
3. **Server.** From `apps/web`:
   `POSTGRES_DB=trader_demo DATABASE_URL= TRADER_DEV_IDENTITY=enabled pnpm exec next dev --webpack`.
   Kill only listeners on the port (`lsof -ti :3000 -sTCP:LISTEN`). `--webpack` because the
   default bundler can loop on "Fast Refresh rebuilding" at the first page load.
4. **Sign in** at `/dev-signin` as `office@demo.invalid`. It lands on `/today`.
5. **Build** on the tokens (`theme.css` and `theme.ts`, held equal by a test) and the shared
   pieces. A string lands in English and Spanish in the same commit.
6. **Look**, in proportion: a text or spacing fix is seen once where it shows; a new or
   changed screen is seen in the session's browser at 390 and 1280 wide, in English and in Spanish,
   after the change. At each width nothing scrolls sideways, focus is visible and in order
   by keyboard, and the console is clean. 768 is looked at once a release, by the review.
   What stands beside a list or a page (a side panel, Hours' day, an invoice's card) is seen
   at 1,024 and 1,200 px too: `LOOK_WIDTHS`.
   A movement is filmed and timed, before and after: `pnpm --filter @trader/web motion`.
7. **Density.** The widths a window is asked are 768, 1,024 and 1,200 px, and a height of 480;
   a list's own column is asked 700 px, a table from it and cards under it (`theme.css` says
   what each is for, `styles.test.ts` holds them). Below 768: 17 px text, no control or row
   under 48 px tall, the main button 56 px in a bar at the window's foot. From it up: 15 px
   text, controls 36 px and none smaller, table rows 48 px, 64 with two lines. A checkbox or
   a radio is its 24 px box inside a line that is the target.
8. **States.** A first load (placeholder rows, never the word "Loading"), empty, a refusal
   under its field, a load failure, and the saved note: each seen, or named as not seen in
   the report. A screen visited before opens on its rows at once.
9. **The phone.** A phone screen is seen in both languages on the simulator, with the
   on-screen keyboard showing, and on the emulator when `affected.sh` says Android; its
   flows and sweep steps are the ones of what changed (the `verify` skill). A change to
   `theme.ts`, `layout.ts`, `src/ui/` or the catalogs sweeps the flows that hold the steps
   it names on the iPhone SE at the largest text; the whole sweep is the release's.
10. **Review.** None per batch. The `release` skill hands every screen a release changes to
    `visual-qa`, once, before its merge. This replaces the review rounds and records of the
    `frontend-excellence` skill. The report names the screens this batch changed, for that
    review.
11. **Report** what was seen at which width and in which language, and what was not seen;
    then `pnpm demo --reset`.
