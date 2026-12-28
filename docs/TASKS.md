# TRADER: tasks

The MVP, the open work that reaches it in order, and what comes after.

## The MVP

**One sentence.** A painter sees their week and clocks in and out on their phone, with or
without signal, offered the clock as they reach the jobsite; the office schedules the crew,
exports payroll hours and invoices the customer from the same record, at a desk or on an
admin's phone.

**Twenty-four screens.** Four public, seven on the phone, thirteen in the office.

**Public**

- Home, at `dsierrapainting.jpteq.app`: D'Sierra Painting's homepage. One page: their logo,
  what they do and where, WhatsApp and email, their own photos, Team sign-in, Get the
  app.
- Get the app: where the invitation message points.
- Privacy. Terms.
- A wrong address or a page that failed: a visitor is shown the way to the homepage, a
  signed-in person the way to Today.

**Addresses.** Everything of D'Sierra's is at `dsierrapainting.jpteq.app`: the homepage at
`/`, and their sign-in, office and public pages beside it. `app.jpteq.app` is the neutral
address: the phone app's API, the Demo company, and the checks a release runs. `jpteq.app`
and `www` only send a visitor to `app.jpteq.app`.

**Phone, in English and Spanish, the language chosen in the app**

- Sign in with one field that takes a mobile number or an email, by texted or emailed
  code; or with Google, and on an iPhone with Apple, where the invitation carries that
  address; then by Face ID or fingerprint once the person turns it on. Trouble signing in?
  is always there: a new phone or a failed read falls back to a code. The address last
  used on the phone is offered, kept on that phone alone.
- Today: the shift's job on a card and one Clock in button. On the clock: a running timer,
  break, switch job (one tap when the schedule leaves one job), and clock out, which asks
  once. Works offline, and sends the moment the signal returns while the app is open; a
  chip always says where the entries stand. The job opens to its address in the phone's maps
  and the office's notes. Reminders from the phone itself, always on: 15 minutes before a
  shift's start, at its end, and when an entry has waited 30 minutes to be sent. Location is
  stamped at each tap, unless the company's switch or the
  person's turns it off, and the app says what it reads before the phone asks. With no
  schedule to choose by, the job offered is the shift's, else the jobsite the phone stands in.
- The clock by notification, for a worker an admin turns it on for in People, once that
  worker has Face ID or fingerprint sign-in on and has allowed it on the phone: inside a
  scheduled jobsite's radius, in the shift's hours, the phone shows a notification; a tap
  and Face ID or fingerprint start the clock with no further screen. Leaving the jobsite
  and the shift's end offer clock out the same way; nothing on a break. Nothing is recorded
  without the tap. The phone itself watches, also while the app is closed, and nothing
  leaves it until the tap.
- Week: my shifts and my hours.
- Me: language, Face ID or fingerprint sign-in, my name and the addresses I sign in with
  (a worker's are the office's, shown greyed; a person with no email adds one, proved by a
  code sent to it), where the clock by notification stands, which the office turns on and
  off, the build's number, sign out.
- A worker's tabs are Today, Week and Me. An admin's are Today, Schedule, Invoices, Crew and
  Me, with no clock and no reminders: an admin is never scheduled. Each of an admin's
  screens keeps its last answer, with its time, while it reads again and when there is no
  signal; a change needs a connection.
- Today, an admin's, where the app opens: the office's Today at a glance, what needs
  attention first, then who is on the clock, who is expected, and money.
- Schedule, admins only: any week of the crew's, a day at a time. Add one shift on one day, the
  person's last job and hours offered; change its person, job, day or hours until it
  starts; remove it, with Undo; end a started one early.
- Invoices, admins only: the list with status, balance and Not sent; one invoice with its
  lines, payments and PDF; email it to the customer; record a payment, starting at what is
  owed and the method that customer last paid with. Nothing is drafted, issued or voided on
  a phone.
- Crew, admins only: today's crew by person or by job, WhatsApp, move someone to another
  job, set a jobsite's location. Adding a shift opens Schedule's form.

**Office, in English and Spanish.** Its screens are for admins. A worker who signs in there
sees their own Today, Week and Me, read only, and clocks on the phone.

- Sign in: one field for a mobile number or an email, and a texted or emailed code; or
  Google; then by passkey on a device where the admin added one. The address last used on
  the device is offered, shown by its ending alone and kept on that device.
- Today: who is on the clock, who is expected and late, sessions left open, money owed.
- Schedule: weekly; one person, one job, one day, start to end; one shift on several days at
  once; Copy last week. Workers only, the person's last job and hours offered, a jobsite
  with no location marked. A shift's person, job, day and hours can be changed until it
  starts. An admin can end a started shift early to move someone. Removing a shift asks
  nothing: Undo brings it back.
- Hours: a week of every active worker by days, with hours or without. Every entry counts.
  Flags are badges, and so are a clock-out on a break and more than 12 hours on the clock. A
  day opens in a side panel, a blank one too, where a mistake is fixed with a correcting
  entry and missing hours start from that day's shift. Payroll hours export as CSV for any
  date range, with the same marks.
- Jobs, and a page per job: its people, hours, invoices, notes and location. The location
  is found from the address when it is saved, and later by itself while the job has none,
  shown with a link to check it, and corrected by a pasted link or from the phone. Its
  radius is the jobsite's own, 250 m unless set and 100 m at least, and decides the
  notification and the flag alike. Customers beside Jobs.
- Invoices, and one invoice: draft → issued → void, numbered in D'Sierra's series, with a
  due date and how to pay, PDF, emailed to the customer, payments recorded from what is
  owed and the method that customer last paid with. The main button is the invoice's next
  step: Issue, then Send, then Record a payment. The list says Not sent until an email has
  gone.
- People: invite by mobile number, by email or both; send the invitation by WhatsApp or by
  email and see where it stands (not sent, sent, verified); change a worker's email and
  sign-in number, which signs them out and is kept on record; sign a worker out everywhere,
  for a lost phone; make admin, deactivate, reactivate, location on or off per person, the
  clock by notification on or off per worker.
- Settings: the company's details as they print on an invoice, schedule enforcement,
  location, Me, language and passkeys.

**Across the office.** The screens are tabs in the header, with no sidebar; below 768 px
they fold into the menu. A screen arrives with its rows. One table, one set of status
badges, a side panel for a row's detail, filters kept in the address, Undo on schedule
edits, keyboard row movement, a command menu. A save over what another screen changed
meanwhile stops and shows it, except a worker's sign-in email or number, which asks first
and then saves.
Compact on a laptop, large targets on a phone. A table shows rows where its own column is
720 px or wider and stacks them into cards below that, whatever the window.

**The look.** D'Sierra's brand. Their roller and brush is the icon. The office, the phone
app, the homepage and the two sign-in screens are on one scheme: their red for an action,
the one main button of a view (on the homepage the main action is WhatsApp's own button,
drawn as WhatsApp gives it, and Email is the second); their navy for what is chosen, a
link, an active tab and a control's edge; the office's current screen is marked in white
on the navy header. The status tones are their own. Bodoni Moda is for display headings,
their wordmark and the homepage's fact figures only; everything else is Inter. A phone
screen opens under their navy, its title in Bodoni Moda and its main fact (Today's clock,
the person's name) on the navy, over their navy's palest tint. An office screen opens under
the navy too: the header's tabs, then the title with the screen's figures beside it. Red
never sits on navy.

**Finish line.** D'Sierra's whole crew runs one full pay period on it: every hour clocked on
a phone, payroll hours exported from TRADER, one real invoice issued and emailed.

**One release.** Everything on the list goes out together. What ships after it is a release
of its own, when there is something to ship. The phone app changes only with a new build; the
office changes the moment a release merges.

**How it reaches phones** (Apple's and Google's pages, read 2026-11-18)

- iPhone: TestFlight public link with a tester cap set to the crew's size. Apple's beta
  review gates the first build that goes to outside testers, so the Demo sign-in without an
  SMS is needed first. A build stops working 90 days after upload: ship a fresh one every 80
  days at most.
- Android: Play's internal testing track (100 testers at most, no review). The tester list
  is made of email addresses, so collect each Android user's Google account email with
  their phone number.
- Location while the app is closed (Apple's and Google's pages, read 2026-12-14): the
  iPhone asks for "Always" after "While Using", and Apple's review of the first outside
  build reads why. Play makes every build that declares it file a form, a video and a
  disclosure, the internal track included, and its review can take weeks. It is filed
  early, from a build that talks to staging; an Android release goes out without the
  permission, on the reminders by time, while Play has not answered.
- Later: a public Play listing first needs a closed test of 12 testers for 14 straight days.
- A build the server no longer accepts says so on a screen of its own, with the way to Get
  the app. The clock keeps working and the entries wait on the phone.

**What follows from these choices**

1. Payroll export is a date-range CSV. There is no pay period to close and nothing is frozen
   after an export.
2. Invoice lines are typed by the admin, with the job's hours shown beside them, each day
   marked with where it is billed already. No pay rates, no job cost.
3. No shift, no clock-in, while the company keeps that switch on: the worker messages the
   office on WhatsApp, and an admin adds a shift in Schedule or moves them from Crew. An offline
   clock-in the schedule no longer allows is kept, flagged, and counts unless the office
   corrects it.
4. A started shift can be ended early by an admin. Nothing else about it changes, and no
   entry is touched.
5. The dashboard is TRADER's own data. Sentry reports errors from the office, the API and
   the phone; nothing measures usage.
6. The product wears D'Sierra's brand, and everything of theirs is at
   `dsierrapainting.jpteq.app`. The homepage's words and photos are theirs, kept in one
   file; nothing on it is invented. The homepage and the office share that address, so the
   homepage never loads anything from another host: no analytics, no widget, no embed. A
   `jpteq.app` address is only ever served by TRADER itself from the repository; a site a
   contractor hosts or edits themselves goes on the contractor's own domain.
7. What prints on an invoice is copied onto it at issue, so an issued invoice's page never
   changes: the company's block and how to pay, the customer's name and address, and the
   job's name. An invoice to a customer is in English.
8. An entry the office writes is flagged `corrected` and never `location`.
9. An address never decides whose data is shown: the signed-in person's company does. The
   phone app and the release checks use `app.jpteq.app`, so no customer's name is built into
   the phone app.
10. In production the Demo company reaches nobody outside: its invoices are emailed only to
    the deployment's allow-list, blank meaning nobody, and it can invite nobody and change
    nobody's sign-in address. Its code is shared by design, so whoever holds it must be
    harmless.
11. The clock by notification is an offer. The entry is the worker's own confirmed tap, at
    the tap's time; arriving and leaving are never recorded, and nothing about them leaves
    the phone. It is off for a person until an admin turns it on for them, and then until
    that person allows it on their phone. An admin turns it off, and so does the office's
    location switch.
12. An admin never clocks and is never scheduled. A person who runs the office and paints
    holds two logins, on two addresses.
13. A jobsite's location comes from Google's Geocoding, asked by the server. The place's id
    is kept and its coordinates are read again within 30 days (Google's terms,
    read 2026-12-14). Nothing of Google's loads in a browser.

## The list

Claude's items first, in the order they are built; then what waits on the owner, on D'Sierra
and on vendors, in the order it blocks. An item's skill is named beside its title; what a
batch runs and what waits for the release's one run is `CLAUDE.md`'s rule 3. An item stays
here until the Markdown commit that finishes its batch, after it is seen working.

### Claude's

**The visual plan, in sixteen batches** (interface-change)

- Approved whole by the owner, and built before the first release. Each batch lands on `main`
  by itself and leaves it fit for a release. Where a line below differs from "The MVP" or
  from a rule, that sentence changes in the commit that changes the screen. A finished
  batch's line goes.
- Stays as it is: the logo, the core colours, both typefaces, both icon sets, every tab, and
  the rules of scheduling, permissions, the clock, sending, rounding, payroll, invoices and
  the PDF.
- Judged, for this plan alone, by three reviewers a batch who did not build it, on the
  running app: hierarchy, space, type, colour, consistency, rows in view, narrow and
  enlarged, states and true figures, going back, motion, accessibility, rules and words,
  craft. The lowest score counts, and each is 9 or more; after three rounds under 9 it comes
  to the owner.

1. The office's type and press: titles in Bodoni Moda's small-size drawing, labels in
   sentence case, section headings 20/26, column names 13/18; a press shows in the first
   frame and goes back in 90 ms.
2. The office's colours, marks and states: a flag or a badge only where something asks for a
   look; Verified, Active, Paid and Void plain words with their mark; a clock left open is
   amber; what removes is navy; a refusal's sentence in ink; the export's count of flagged
   entries from the server; missing hours say no break is recorded with them.
3. The office's measures and the page's head: rows of 48 px, gaps of 32, 24 and 16, one
   height for the navy head, tables from 700 px of their own column. Beside 768 px, the
   widths 1,024 and 1,200 px and a height of 480.
4. The office's side panel: one of 512 px for every record and every Add, its buttons in a
   foot that stays; from 1,024 px the list beside it stays in use; Back closes it first, and
   typed text is asked about before it is lost.
5. The office's motion: a record opens in 180 ms over 8 px and leaves in 120; old figures
   leave with the press, grey bars from 300 ms; Undo stays 8 s and fades; Schedule says
   "moved" only once the server has answered.
6. Hours: from 1,200 px a day opens in a column beside the week, and that column lists at
   rest the days that ask for a look; below 1,200 px in the panel, the week moved over
   beside it. A day links to its planned shift.
7. Schedule and Today: the week moves over beside an open shift, which shows its job's
   address and notes; what asks for attention on one line each, its act at the end, a
   forgotten clock-out's Correct among them.
8. Jobs, Customers, People and Settings: Jobs and Customers as two titles, counts beside the
   filters, a customer's jobs, each fact of a person with its own Change. A job's next step
   is the first open one after the last reached; invoiced and unpaid, it says what is owed.
9. Invoices: an invoice laid out as a document, its number in Inter, what is owed and the
   next act in a rail beside it from 1,200 px and on a card over it below that; the list
   with what is owed, overdue and paid this month. The PDF is not touched.
10. The worker's office, and the office on a phone: the work first, rows in one list, the
    main button in a bar at the foot; a total for each whole week; a worker's number and
    email as facts, not greyed boxes.
11. Public pages, sign-in, menus and the pages that say no: the new measures, one way on
    from each, the homepage's headline 48 px and its four colours together; Privacy and
    Terms keep every word; the language before signing in, and a message to the office from
    someone not added; headings in the person's menu and in search.
12. The phone's foundations: the navy band with its figures and the age of its answer, rows
    of 64 pt in one card, the open tab's icon filled, the flag, "Sent" as an outline, and
    "Checking…" until the first check has answered.
13. The phone's sheets, foot and motion: no handle and no pull-down, a head and a foot that
    stay, an X, a shade that does not move; typed text asked about. The main button always in
    view, at the largest text too but for Schedule, Crew and the pages that ask for a
    permission. In "Clock out?", Keep working comes first.
14. The worker's phone: today's entries under the job, each with its state, with failure
    tests; a total for each whole week; tomorrow's job; WhatsApp to the office in a job's
    sheet; the language before signing in.
15. The admin's phone: figures in the band and one card of rows on Today, Schedule, Crew and
    Invoices; a row on Today opens the person. Then one build, after which Apple's review
    text and Google's video are the owner's to redo.
16. Everything together: the states no picture shows, every suite, the whole sweep, the
    recordings, VoiceOver and TalkBack, the walk's words, the Figma file.

- Done when: the last batch is closed with each quality at 9 or more for the whole app.

**Sync on open and on reconnect** (backend-change)

- Built, with its tests; `reconnect` passes on the Android emulator.
- Done when: the walk's step 9 passes on the iPhone, which no simulator can show.

**The admin's phone: one kept read** (interface-change)

- Built: Today and Crew read `overview.today` through one store, fresh for 30 s.
- Done when: staging's log holds one `overview.today` at an app start of a preview build.

**The clock by notification** (backend-change)

- Built, with its failure tests. On the iPhone simulator `arrival-offer` goes from arriving
  to a running clock; the switch's flow passes on both phones.
- Done when: "The field check" passed. It is the only proof that a closed app is woken.

**Office look: the top bar** (interface-change)

- Built. Left: Today, Schedule and Invoices timed on staging, signed in, with the numbers in
  the commit; and the release's own whole sweep and visual-qa.
- Done when: the times are recorded, every screen is clean in the whole sweep, and visual-qa
  reports no Critical or High.

**Polish: what the four batches left** (interface-change)

- The homepage's headline on an Android phone: whether Chrome finds its fitted stand-in is
  seen on a phone.
- Done when: each line is built, or closed on the owner's word.

**Office and public: what the drawing found** (interface-change)

- Built, the office suite green. Left to look at on staging, at 390 and 1280 in both
  languages: Add shift filled, the worker's Today, People's send, missing hours, and Hours'
  row. Get the app's other store waits for the store links.
- Done when: each is seen.

**Validate the widened address check** (backend-change)

- In the release after the one that ships `0001_email_claim.sql`: a migration that runs
  `VALIDATE CONSTRAINT address_changes_not_own`, added NOT VALID there
  (`docs/ARCHITECTURE.md`, Migrating a live database).
- Done when: `convalidated` is true for it on staging and in production.

### The owner's

`<angle brackets>` mark a value only the owner holds.

**Staging and vendor leftovers**

- When: any time before the walk.

| Part                                     | Done already when                                                                                                                                                | If not                                                                                                                     |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| a. The migrator string in `.env.staging` | The check below prints `0`                                                                                                                                       | The repair below, then the check again                                                                                     |
| b. `E2E_COMPANY_ID`                      | `gh variable list --env staging` does not list it                                                                                                                | `gh variable delete E2E_COMPANY_ID --env staging`                                                                          |
| c. Clerk's delete switch                 | Clerk, Trader, Development, Configure, User & authentication, User model, User permissions: "Allow users to delete their account" is off and offers nothing more | Press "Apply to existing users" on that row. It removes nobody                                                             |
| d. The Vercel project `trader`           | Vercel lists `trader-staging` alone                                                                                                                              | Project `trader` (every deployment reads Canceled): Settings, General, Delete Project                                      |
| e. Three stale variables at Vercel       | `trader-staging`, Settings, Environment Variables: one row `CLERK_AUTHORIZED_PARTIES`, none named `INVOICE_EMAIL_ALLOWLIST`                                      | Remove the two rows scoped to Preview, branches `release-0.1` and `staging-preview`, and the row `INVOICE_EMAIL_ALLOWLIST` |
| f. Two stray Neon branches               | Neon, `Trader-staging`, Branches: `staging` alone                                                                                                                | Delete `restore-drill-20261114` and `release-0.1-migration-rehearsal`                                                      |
| g. Optional, blocks nothing              |                                                                                                                                                                  | GitHub, Settings, Code security: push protection, CodeQL, Dependabot alerts, as you wish                                   |

Part a. The check prints `1` while the string is cut off:

```sh
cd ~/Documents/TRADER && grep -cE '^(STAGING_)?MIGRATOR_URL=.*&ch.?$' .env.staging
```

The repair: copy staging's direct connection string in Neon (`Trader-staging`, the owner's
role, pooling off), run the first line, paste at the silent prompt, press Return, run the
rest:

```sh
read -rs URL
URL="$URL" perl -i -pe 's/^STAGING_MIGRATOR_URL=.*/STAGING_MIGRATOR_URL=\x27$ENV{URL}\x27/' .env.staging
unset URL; pbcopy </dev/null
```

- Tell Claude: "The leftovers are done."

**The field check**

- When: when Claude asks, after "The clock by notification" is on a build.
- Do: the walk's steps 30 to 32 alone, at one real address, on both phones.
- Tell Claude: "The field check passed on iOS build `<n>` and Android build `<n>`." Or what
  each phone did, and each phone's battery figure.

**Play: filed early**

- When: after the field check. Play shows its sign-up price. Its answer can take weeks, and
  the release does not wait for it.
- Do: play.google.com/console: create the app `app.jpteq.trader` and its Internal testing
  track. Then the review build, which talks to staging:

```sh
cd ~/Documents/TRADER/apps/mobile && npx --yes eas-cli@27.10.0 build --platform android --profile review
```

- Then: upload it to Internal testing. App content, Sensitive app permissions, Location
  permissions: the text Claude gives, a video of 30 seconds or less from the Android phone
  as an unlisted YouTube link, the privacy policy's address and the Demo sign-in.
- Tell Claude: "Play has the declaration." Later: "Play approved it." or what it answered.

**The preview builds and the walk**

- When: when Claude asks for the builds, after every item of Claude's. Production waits on it.
- Builds: delete TRADER from both phones first, then:

```sh
cd ~/Documents/TRADER && gh workflow run "Preview builds" --ref main
```

- See: expo.dev, account `jpteq`, project `trader`, Builds: two builds of `main`'s commit,
  version 1.0.0. iPhone: open the iOS build's page on the phone, Install (if it will not
  open: Settings, Privacy & Security, Developer Mode). Android: open the Android build's
  page, download, allow the install.
- The walk. A is the iPhone, B the Android phone, L the laptop on staging's office
  (`scripts/staging.sh url` prints the address). You are an admin on your own number; the
  clock is walked as two workers, Walk Painter on A and Walk Worker on B. Quoted
  words are the catalog's; Claude's request for the builds lists any a later change reworded.

| #   | Do                                                                                                                                                                                                                                                                                                              | Expect                                                                                                                                                                                                                                               |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | L: sign in with your number and the texted code                                                                                                                                                                                                                                                                 | Today opens                                                                                                                                                                                                                                          |
| 2   | L, within ten minutes: Today's band offers a passkey. Add one with the Mac's Touch ID. Sign out, sign in with the passkey. Settings, Passkeys: remove it                                                                                                                                                        | Added. In with no code. Removed                                                                                                                                                                                                                      |
| 3   | L, Settings: schedule enforcement on, the company's phone set to A's number. Jobs: two, the first by a real address near you, the second with no location                                                                                                                                                       | Saved. Job 1 shows the address Google matched and a link to its pin                                                                                                                                                                                  |
| 4   | L, People: invite "Walk Worker" with `<an inbox of yours on staging's MAIL_ALLOWLIST>`, no number, and "Walk Painter" with `<a second inbox on it>`. Send both by email                                                                                                                                         | "Not sent", then "Sent · not verified". The invitation arrives                                                                                                                                                                                       |
| 5   | L, Schedule: Walk Painter on job 1 from ten minutes from now; Walk Worker on job 1 all day                                                                                                                                                                                                                      | Both show. You, an admin, are not offered                                                                                                                                                                                                            |
| 6   | A: allow notifications, sign in as Walk Painter by emailed code, turn on Face ID when offered, close the app                                                                                                                                                                                                    | Week shows the shift, in 12-hour time                                                                                                                                                                                                                |
| 7   | A: 15 minutes before the shift's start, tap the reminder                                                                                                                                                                                                                                                        | It arrives with the app closed. Today opens                                                                                                                                                                                                          |
| 8   | A: sign out, sign in by Face ID. Sign out, cancel Face ID once                                                                                                                                                                                                                                                  | In by Face ID. After the cancel, the code signs in                                                                                                                                                                                                   |
| 9   | A: clock in, airplane mode on, clock out. Swipe the app away, open it and wait ten seconds, then airplane mode off                                                                                                                                                                                              | "Worked today" counts the running clock. The chip reads "Saved on phone", then "Sent" within seconds of the signal                                                                                                                                   |
| 10  | A: airplane mode on. L: move Walk Painter's shift's end. A: open Week, then airplane mode off                                                                                                                                                                                                                   | "This may be out of date. Connect to check it." Online, the new time                                                                                                                                                                                 |
| 11  | B: sign in with Walk Worker's address and the emailed code, turn on fingerprint. L, a private window: the same sign-in                                                                                                                                                                                          | People reads Verified. The office shows Walk Worker their Today, Week and Me, and nothing to change                                                                                                                                                  |
| 12  | B: clock in on job 1. A: sign out, sign in as yourself by texted code; the app opens on Today, with five tabs and no clock. Crew: move Walk Worker to job 2. B: Switch to job 2                                                                                                                                 | "Moved." B's button names job 2, and one tap switches                                                                                                                                                                                                |
| 13  | A, Crew, job 2: "Set the jobsite's location here"                                                                                                                                                                                                                                                               | "Location set."                                                                                                                                                                                                                                      |
| 14  | L, Hours, Walk Worker, today: void the open time                                                                                                                                                                                                                                                                | Today reads them off the clock. Their shift can be edited again. B's clock ends with no "Not accepted"                                                                                                                                               |
| 15  | L, People, Walk Worker: change the email to `<a Google account of yours on MAIL_ALLOWLIST>` and add B's number                                                                                                                                                                                                  | It asks first, naming them. B's chip reads "Needs attention", and its sheet offers "Sign in again". The panel lists both changes                                                                                                                     |
| 16  | B: "Sign in again", by fingerprint                                                                                                                                                                                                                                                                              | Refused: the code screen shows, and Me reads fingerprint off. The new address's code signs in                                                                                                                                                        |
| 17  | B: sign out. Sign in as yourself by texted code and turn on fingerprint. Sign out, sign in by fingerprint. Then sign out, sign in as Walk Worker by code and turn fingerprint on                                                                                                                                | You are signed in, not Walk Worker: the second key replaced the first. If it refuses instead, tell Claude                                                                                                                                            |
| 18  | A, the office in Safari: People, Walk Worker, Send by WhatsApp                                                                                                                                                                                                                                                  | WhatsApp opens B's chat with the invitation ready                                                                                                                                                                                                    |
| 19  | A, Crew, Walk Worker's sheet: WhatsApp. L: remove Walk Worker's shifts. B, Today: the office's WhatsApp button                                                                                                                                                                                                  | Each opens that number's chat. Nothing dials                                                                                                                                                                                                         |
| 20  | B, then A: sign out, Continue with Google with step 15's account. A also: Continue with Apple                                                                                                                                                                                                                   | The sheet returns to the app. Signed in where the email is a person's; otherwise "No company has added this sign-in"                                                                                                                                 |
| 21  | A, VoiceOver on: a. a wrong code at sign-in; b. rotor on Headings, each tab; c. Me's two pairs; d. Invoices, one invoice; e. Schedule, Add a shift, "Starts: 15 minutes later"; f. Me, Español                                                                                                                  | a. "That code did not work. Check it, or ask for a new one." unasked; b. "Today, heading", and so for Schedule, Invoices, Crew, Me; c. "selected" on the chosen one; d. its number, its status and what is owed; e. the new time; f. a Spanish voice |
| 22  | B, TalkBack on. L: give Walk Worker a shift on job 2 from now. B: open Week, airplane mode on, clock in on job 2. L: remove that shift. B: airplane mode off                                                                                                                                                    | "Not accepted" is spoken, with an error vibration. The sheet lists the refusal, and Today says it                                                                                                                                                    |
| 23  | B, TalkBack still on: 21a and 21c, then Today with the clock running                                                                                                                                                                                                                                            | The same words; the job row with no symbol named, the timer as hours and minutes                                                                                                                                                                     |
| 24  | The Mac, VoiceOver on (Cmd+F5), L: save a change in Settings, move a shift in Schedule                                                                                                                                                                                                                          | "Saved." and "Undo" are spoken. Cmd+Z undoes the move                                                                                                                                                                                                |
| 25  | A, Schedule: add a shift for Walk Painter tomorrow, the last job offered; move it an hour; remove it; Undo                                                                                                                                                                                                      | Each change shows on L, and the shift is back after Undo                                                                                                                                                                                             |
| 26  | A and B: the phone's largest text size (iPhone: Settings, Accessibility, Display & Text Size, Larger Text, the slider to its end; Android: Settings, Display, Font size, its end). Open Sign in and every tab, a worker's three on B and an admin's five on A, in English then Spanish. Then the text size back | Nothing cut short, no word broken inside itself, nothing past the screen's side, every button whole and reachable by scrolling                                                                                                                       |
| 27  | A, Me: press and hold the build's number. Send Claude the first sentence below                                                                                                                                                                                                                                  | "Test report sent." Claude reads Sentry and Clerk back and names the report in `trader-phone`                                                                                                                                                        |
| 28  | L: read `/privacy` and `/terms` in both languages. Send the second sentence                                                                                                                                                                                                                                     | Claude deletes the draft band. No build                                                                                                                                                                                                              |
| 29  | L: issue an invoice on job 1. A, Invoices: open it, Email to customer with `<an inbox on MAIL_ALLOWLIST>`, then Record a payment                                                                                                                                                                                | Not sent on A and on L until the email goes. The amount starts at what is owed. L shows the payment                                                                                                                                                  |
| 30  | A: sign out, sign in as Walk Painter. L, People: turn on the clock by notification for both. A and B: open the app. L: both on job 1 from twenty minutes from now. Swipe both apps away, walk 300 m off, walk back                                                                                              | Each page shows before its prompt. Inside the shift's hours each phone shows the notification; a tap and Face ID or fingerprint, and Today has the clock running with nothing else asked                                                             |
| 31  | A and B: tap the same notification again if it is still listed. Then walk 300 m off and tap what arrives                                                                                                                                                                                                        | Still one clock-in each. The offer to clock out arrives; a tap and Face ID or fingerprint end the clock. Hours on L shows one session each, with no location flag                                                                                    |
| 32  | A and B: restart the phone, open the app once, swipe it away; B: battery saver on. L: both on job 1 again. Walk back in. That evening, each phone's battery page                                                                                                                                                | The notification arrives on both. TRADER's share of the battery, told to Claude                                                                                                                                                                      |
| 33  | L, People: deactivate Walk Worker. B: open the app, tap the chip, "Sign in again", by fingerprint                                                                                                                                                                                                               | The chip reads "Needs attention". Fingerprint is refused and the key is gone                                                                                                                                                                         |
| 34  | A: airplane mode on, clock in, swipe the app away. When the reminder comes, tap it, then airplane mode off                                                                                                                                                                                                      | It arrives after 30 minutes with the app closed, and opens Today. "Sent" within seconds of the signal                                                                                                                                                |
| 35  | L, People, Walk Painter: Sign out everywhere. A: open the app, tap the chip, "Sign in again", by Face ID                                                                                                                                                                                                        | It asks first, naming them. Within a minute the chip reads "Needs attention". Face ID is refused: "You can no longer sign in with Face ID on this phone. Use a code instead." The same address's code signs in                                       |

- Not walked: an expired code, too many tries and a locked sign-in rest on their tests; the
  phone's 25 s wait for the server rests on its tests.
- Done when Hours on L shows the walk's time once, per job, with its flags.
- Tell Claude: "The walk is done on iOS build `<n>` and Android build `<n>`. Every step
  passed." Or: "Failed: step `<n>` on `<phone>`: `<what you saw>`." Then: "I saw the report
  arrive. I approve the privacy policy and the terms."

**Production, one gate**

- When: after the walk passes and the draft band is gone from `main` and green. In one go,
  by `README.md`, "Make production exist"; nothing of it earlier.
- First: the production blocks return to `.claude/settings.json` before the `production`
  branch is created. Claude prepares them from the list in 2394dc1; you apply them.
- Money that starts: Clerk's paid plan and each texted code; Neon's second project; Vercel's
  second project and its firewall rule. Each vendor shows its price at the step. Neon's
  compute kept awake or left to sleep is chosen here, on the first call's measured time and
  the price read that day.
- Google's key again: `trader-production`, Settings, Environment Variables, `GOOGLE_MAPS_KEY`.
- Apple's export question: the app declares exempt encryption only. Check on Apple's page
  (Complying with Encryption Export Regulations) whether the year-end self-classification
  report applies to you.
- Waits: Clerk's DNS check. Vercel and GitHub go on meanwhile; the sign-ins wait.
- See: `https://app.jpteq.app/api/ready` answers `"ready":true` with production's commit, and
  `"demo":true` once the Demo pair is set. `https://dsierrapainting.jpteq.app` is D'Sierra's
  homepage.
- Tell Claude: "Production exists. The Apple app's id is `<the number App Store Connect
shows>`." Claude puts it in `apps/mobile/eas.json` as `submit.production.ios.ascAppId` and
  pushes it to `main` before the release's pull request.

**The release**

- When: after "Production, one gate", with the app's id on `main`, green and served by
  staging. By `README.md`, "Release to production".
- See: `https://app.jpteq.app/api/ready` names the merged commit.
  `https://dsierrapainting.jpteq.app/get` hands each phone its link.
- Tell Claude: "The release is live. iOS build `<n>`, Android build `<n>`. Both minimums and
  both links are set."

**The finish line and the first bill**

- When: after the release.
- Do: the crew runs one full pay period on real phones. Hours, that period, Export. Issue and
  email one real invoice. A fault goes to Claude and ships by README's release procedure, run
  again; a phone fix is a new build. Then send D'Sierra the first bill.
- Tell Claude: "The finish line is met: the pay period `<dates>` ran on the phones, payroll
  was exported, invoice `<number>` was emailed."

### D'Sierra's

- Camera originals and a mark with no white background: block nothing. Claude swaps the files
  in before or after the release.
- Their word, through the owner, before the crew is invited: that they want the clock by
  notification, and for which of their crew; who is an admin and who a worker; a second address
  for anyone who is both.

### Vendors'

- Clerk's DNS check: blocks production's sign-ins. Vercel and GitHub go on meanwhile.
- Apple's review of the first external build: blocks the TestFlight public link, so Get the
  app's iPhone link and the iPhone crew's invitations. It reads why the app asks for "Always".
- Play's answer to the declaration: blocks the clock by notification on Android alone.
- Play's link: a first release's link can take some hours. Blocks Get the app's Android link
  and the Android crew's invitations.

## After MVP

In the order it would come back. The owner reorders at will.

- Pay periods: close, lock, late adjustments.
- Materials and receipt photos.
- Day closeout.
- Pay rates and job cost.
- QuickBooks exports, once the partner's edition is known.
- Approval queue, only if the flags prove too weak.
- Credit memos.
- For D'Sierra's customers: a Send reminder button on an overdue invoice; a page per
  invoice, with no login, that shows when it was opened; a receipt when an invoice is paid,
  with the company's review link.
- Public App Store and Play listings, with the account-deletion flow the stores require.
- A nightly database backup outside Neon, with a restore check.
- Push notifications.
- The clock by notification on an iPhone without "Always", by the system's own trigger.
- A jobsite's address suggested while typing; a map with a pin.
- On the admin's phone: a shift on several days, Copy last week, drafting an invoice,
  marking one sent by hand.
- Audit log, a sync diagnostics screen, a job's timeline.
- Product analytics, once there is more than one crew to learn from.
- A second contractor: self-serve onboarding, a brand of TRADER's own, each company's logo
  on its invoices and its homepage on its own domain.
- Payments and a customer portal.
- An estimate request form.
- Smaller switches: the early clock-in minutes, an Idle preset for jobs, invoices to
  customers in Spanish.
- For the workflow: scheduled Claude Code runs, the nightly run of the checks and the
  Android flows among them; a separate GitHub identity or a scoped token for a hard
  production lock; vendor sign-ins for Claude that cannot reach production; the browser
  suite on the demo data inside `check`; a Claude Code session of its own on the
  workstation, with the rule for two sessions on one list.
- The load baseline: load tools on the workstation, data in four sizes, the scenarios,
  latency budgets written from the first run.
- Read scaling: a job list of names only, Today's read by column, office lists that say when
  they are cut short, one settings statement where there are three, an index only where a
  measured plan needs one.
- Simplification, the rest: the test harness (one clock, one id maker); one Clerk client and
  one error-report allow-list.
- One money rule: an invoice's balance worked out once in the database, the void rule in the
  trigger, the invoice list's presets in SQL.
- Identity before a second contractor: an invitation bound by its tag, addresses across
  companies. The owner first sets a session claim on both Clerk instances.
- Deep load testing: load, stress, spike and soak; races on a payment, a void, a send, a
  move against a clock-in, and a job's two writers.
- The gates: lint for unused code and needless conditions, a parity test for the local
  check, job timeouts, a workflow linter, the phone's store under test, the phone flows in
  CI.
- Operator signals: the request id reaches the person; a mail provider's failure is noticed;
  no lock is held across a call to a vendor; a server that hangs past the phone's deadline
  is noticed from the server's side.
- A cloud device farm before a release: the layout sweep on real phones of many makers.
- Passkeys in the phone app.
- A developer console.
- Crews and foremen.
- A mail the provider accepted is not recorded "failed" when the call times out.
- A development build's error report carries no file path.
- TypeScript 6.
- Sign-in codes over WhatsApp, if Clerk offers it for sign-in.
- Messages TRADER itself sends over WhatsApp's Business Platform.
- Office: the rest of the repeated interface code onto shared pieces.
- Phone: the rest of the repeated interface code onto shared pieces.
- The demo data holds an entry outside the schedule and a session left open.
- One main button a screen, on the phone: Me, the sync sheet when only a refusal is listed.
- Office steps: a forgotten clock-out closed in one action (Hours); New invoice's job list
  marks archived jobs and tells like names apart.
- Sign in on the phone: the refusal sits beside the code field.
- Phone polish: choices are spoken as choices (Me, Today); On the clock has its icon (Week).
- The theme test compares sizes as well as colours.
