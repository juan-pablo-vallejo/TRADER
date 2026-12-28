// The office's English catalog, and the shape of every catalog: `es.ts` is held to this
// one's keys by the compiler, so a key missing from either fails `pnpm typecheck`. Not
// `as const`: a sentence is a string in the shape, so another language's sentence fits it.
// The phone app's strings are its own two catalogs (apps/mobile/src/i18n).
import {
  EARLY_MINUTES,
  LONG_STRETCH_HOURS,
  MAX_JOBSITE_RADIUS_M,
  MIN_JOBSITE_RADIUS_M,
} from "@trader/api/contract";

export const en = {
  devSignIn: "Development sign-in",
  devSignInBadEmail: "Enter an email address.",
  email: "Email",
  signIn: "Sign in",
  signOut: "Sign out",
  // The homepage's way in for the crew and the office.
  teamSignIn: "Team sign-in",
  // The homepage and `/get`, the page an invitation points to.
  getApp: "Get the app",
  whatsAppChat: "Message us on WhatsApp",
  emailUs: (address: string) => `Email ${address}`,
  photos: "Our work",
  // D'Sierra's homepage: what its sections and controls are called. Its own words, the
  // ones D'Sierra sent, are (public)/home-content.ts.
  home: {
    contact: "Contact",
    emailShort: "Email",
    beforeAfter: "Before and after",
    before: "Before",
    after: "After",
    // On a phone, under one job's strip: what a press shows, as the other half is showing.
    seeFinished: "See it finished",
    seeBefore: "See it before",
    whatWeDo: "What we do",
    services: "Services",
    projects: "Projects",
    team: "For the team",
    elsewhere: "More of our work",
    // A photo in the gallery opens larger, one at a time.
    viewPhoto: (what: string) => `View larger: ${what}`,
    viewer: "Photos of our work",
    previous: "Previous photo",
    next: "Next photo",
    photoOf: (n: number, total: number) => `${n} of ${total}`,
  },
  get: {
    title: "Get the TRADER app",
    explain: "The app the office invited you to: your week, and clocking in and out.",
    iphone: "Get it for iPhone",
    android: "Get it for Android",
    // A store's link that is not set, and what to do about it.
    linkMissing: "The link is not here yet.",
    askOffice: "Ask the office for it.",
    // Beside that line, where the office has a WhatsApp number.
    askOnWhatsApp: "Ask the office on WhatsApp",
    // Under a phone's own button: the other store's link.
    otherAndroid: "On an Android phone instead?",
    otherIphone: "On an iPhone instead?",
    androidNote:
      "On Android the office must first add your Google account to the testers. If the page says the app is not available, ask them to add you.",
    thenSignIn:
      "Then open the app and sign in with the mobile number or the email the office invited you with.",
    home: "Back to the homepage",
  },
  // The header's menu behind the person's name.
  account: "Your account",
  // The command menu (command-menu.tsx).
  command: {
    title: "Search or run",
    open: "Search",
    placeholder: "A person, a job, a customer, an invoice, or what to do",
    // Below 768, where the field has no room for the whole of it.
    placeholderShort: "Person, job, customer…",
    placeholderWorker: "A page: Today, Week, Me",
    whatYouCanDo: "What you can do",
    results: "What was found",
    hint: "Up and down to choose, Enter to go, Esc to close.",
    // Below 768, where there are no keys to name.
    hintTouch: "Choose one to go there.",
    hintNone: "Esc to close.",
    none: "Nothing by that name.",
    // Where a list it looks through did not load.
    unread: "The search did not load. Check the connection and try again.",
    inactive: "Deactivated",
    // Said at the end of a record's line; an act and a screen are their own name.
    kinds: {
      person: "Person",
      job: "Job",
      customer: "Customer",
      invoice: "Invoice",
    },
    actions: {
      shift: "New shift",
      job: "New job",
      customer: "New customer",
      invoice: "New invoice",
      invite: "Invite a person",
      export: "Export hours",
    },
  },
  // The keys of the tables and the schedule (keyboard-rows.tsx).
  keys: {
    title: "Keyboard",
    open: "Keyboard shortcuts",
    explain:
      "In any table and in the schedule. A key does nothing while you are typing in a field. Everything here can also be done with the pointer or with Tab.",
    // What each key does. The keys' own names are not words of a language
    // (keyboard-rows.tsx), but for the space bar.
    space: "Space",
    does: {
      next: "Next row. From the page, J or K goes to the table's first row; in the schedule they step through a cell's shifts first.",
      previous: "Previous row.",
      along: "Along the row: the next cell of the week in Hours and in the schedule.",
      open: "Open the row's panel or page.",
      close: "Close the panel. The focus goes back to where it was.",
      tab: "The next control, as everywhere.",
      menu: "Search or run, from any screen.",
      undo: "Undo what was just done, while its note shows.",
      help: "This list.",
    },
  },
  // The two titles of one place: a job belongs to a customer.
  jobsTabs: "Jobs and customers",
  // Said to a screen reader while a list's first rows are on their way.
  loadingRows: "Loading",
  // Where a person chooses their language: each language under its own name.
  language: "Language",
  languages: { en: "English", es: "Español" },

  // Navigation
  navigation: "Office",
  menu: "Menu",
  skipToContent: "Skip to content",
  nav: {
    today: "Today",
    people: "People",
    customers: "Customers",
    jobs: "Jobs",
    schedule: "Schedule",
    hours: "Hours",
    invoices: "Invoices",
    // A worker's own week, and their own record (destinations.ts).
    week: "Week",
    me: "Me",
  },
  // A worker's office: their own Today and Week, read only, in the phone's words
  // (apps/mobile/src/i18n), so both say the same. They clock on the phone.
  worker: {
    // Today's band: the hours worked today beside the title.
    workedToday: "Worked today",
    off: "You are off the clock.",
    // Under the job's name: when the clock began, its day too where that was not today. On a
    // break it says that it is the clock's beginning, not the break's.
    since: (time: string, day: string | null) =>
      day === null ? `Since ${time}` : `Since ${day}, ${time}`,
    onClockSince: (time: string, day: string | null) =>
      day === null ? `On the clock since ${time}` : `On the clock since ${day}, ${time}`,
    onTheClock: "On the clock",
    onBreak: "On a break",
    earlier: (job: string, day: string) =>
      `You are still on the clock at ${job} from ${day}. Clock out on the phone.`,
    shiftHours: (span: string) => `Your shift: ${span}`,
    noShift: "You have no shift today.",
    noMoreShifts: "You have no more shifts today.",
    nextShift: (job: string, start: string) =>
      `Your next shift is at ${job} at ${start}.`,
    message: "Message the office",
    messageOffice: "Message the office on WhatsApp",
    address: "Address",
    noAddress: "The office has not added an address.",
    notes: "Notes from the office",
    noNotes: "No notes for this job.",
    // Nothing here clocks: where that is done.
    onPhone: "You clock in and out in the TRADER app on your phone.",
    weekTitle: "Week",
    shifts: "Your shifts, the next two weeks",
    nothingScheduled: "Nothing scheduled. Ask the office.",
    today: "Today",
    hours: "Your hours, the last two weeks",
    noHours: "No hours to show.",
    stillOpen: "On the clock",
    dayTotal: (hours: string) => `${hours} in all`,
    // The two weeks shown began in the middle of this one: it has no total.
    partOfWeek: "Part of a week",
    // What each flag of an entry says, in words, as the phone says it: one that asks for a
    // look is led by the office's own name for it (reasonTags).
    flags: {
      offline: "Offline: saved on the phone and sent later.",
      corrected: "Corrected: the office corrected this.",
      user_timed: "Entered by hand: the time was typed, not clocked.",
      location: "Location: none, or away from the jobsite.",
      clock_skewed: "Phone clock off: this phone's clock looked wrong.",
      unscheduled: "Not on the schedule: the office may check it.",
    },
    // Me: their own record, which the office changes, by whether it holds an email.
    howYouSignIn: "How you sign in",
    codeSentHere: "Your sign-in code is sent here.",
    officeChanges: "The office changes your name, number and email.",
    officeChangesNoEmail: "The office changes your name and number.",
  },
  hoursTitle: "Hours",
  people: "People",
  // People's fact on its band: everyone not deactivated.
  peopleActive: "Active",
  customers: "Customers",
  jobs: "Jobs",
  // The Weekly Schedule screen: a shift is a "Shift", a job a
  // "Job". One namespace, so its many words cannot collide with the flat keys above.
  schedule: {
    // One name, as the menu's link and the tab's title have it.
    title: "Schedule",
    // The two arrows beside the week's dates.
    previousWeek: "Previous week",
    nextWeek: "Next week",
    view: "View",
    byPerson: "By person",
    byJobsite: "By job",
    person: "Person",
    choosePerson: "Choose a person",
    jobsite: "Job",
    everyone: "Everyone",
    showPerson: "Show",
    day: "Day",
    addShift: "Add shift",
    // Under the hours, once the person's last job and hours stand in the form.
    lastFilled: "Their last job and hours are filled in. Change what differs.",
    addShiftFor: (name: string, day: string) => `Add a shift for ${name} on ${day}`,
    copyLastWeek: "Copy last week",
    noShifts: "No shifts this week.",
    noCrew:
      "There is no active crew, so there are no shifts to show. Add the people who work for you.",
    // How many a day holds, in the strip of days.
    shifts: (n: number) => (n === 1 ? "1 shift" : `${n} shifts`),
    // How many the week holds, and over who has none on the chosen day: on a phone.
    inWeek: (n: number) => (n === 1 ? "1 shift this week" : `${n} shifts this week`),
    noShiftThisDay: "No shift this day",
    people: (n: number) => (n === 1 ? "1 person" : `${n} people`),
    locked: "Started",
    lockedExplain:
      "Someone has clocked in on this shift, so its job, day and start are fixed. It can end early, and the person can move to another job.",
    personWeek: (name: string) => `${name}'s week`,
    personWeekEmpty: "No shifts this week yet.",
    endEarly: "End early",
    endEarlyAt: "Ends at",
    endEarlyEffect: (name: string, jobsite: string, was: string, at: string) =>
      `${name}'s shift at ${jobsite} will end at ${at} instead of ${was}. Recorded hours do not change: they clock out on their own phone.`,
    endedEarly: "The shift now ends earlier.",
    notEarlier: "Choose a time before the end the shift has now.",
    notAfterStart: "Choose a time after the shift's start.",
    move: "Move to another job",
    moveTo: "Move to",
    moveNow: (time: string) => `Moves at ${time}, the time now.`,
    moveEffect: (name: string, from: string, to: string, at: string, end: string) =>
      `From ${at}, ${name} is scheduled at ${to} until ${end}, and the shift at ${from} ends at ${at}. They switch job on their own phone.`,
    moved: "Moved. They switch job on their own phone.",
    moveNotNow: "Moving is for a shift that is under way today.",
    sameJob: "They are already on that job.",
    correctInLabor: "Correct in Hours",
    // Under the person's name, over their shift: "Shift · Fri, Dec 25 · Open the job page".
    shift: "Shift",
    openJob: "Open the job page",
    // Under the job a form names, when the clock cannot find it.
    jobNowhere: "This job has no location yet.",
    days: "Days",
    start: "Start",
    end: "End",
    save: "Save shift",
    add: "Add shift",
    addShifts: (n: number) => (n === 1 ? "Add 1 shift" : `Add ${n} shifts`),
    remove: "Remove shift",
    // A change shown at once, in the toast that offers Undo, and what became of it.
    saving: "Saving…",
    did: {
      moved: (name: string, day: string) => `${name}'s shift moved to ${day}.`,
      changed: (name: string, hours: string) => `${name}'s shift changed to ${hours}.`,
      removed: (name: string, day: string) => `${name}'s shift on ${day} removed.`,
    },
    undo: "Undo",
    undoneChange: "Undone: the shift is as it was.",
    undoneAdd: "Undone: nothing was added.",
    notDone: (why: string) => `Nothing was saved. ${why}`,
    // No answer came, and the change may have been made.
    unknownOutcome:
      "We could not tell whether that went through. Look at the week. Trying again is safe.",
    // Beside the reason a change was refused: its panel, with what was chosen in it.
    openAgain: "Open it again",
    notUndone: (why: string) => `It could not be undone. ${why}`,
    added: (n: number) => (n === 1 ? "1 shift added." : `${n} shifts added.`),
    alreadyThere: (n: number) =>
      n === 1 ? " 1 was already there." : ` ${n} were already there.`,
    // Before the reason.
    notAdded: (day: string) => `${day}: not added.`,
    pickDay: "Choose at least one day.",
    endAfterStart: "The end must be after the start.",
    overlap: (other: string, hours: string) => `Overlaps ${other} during ${hours}.`,
    thisShift: "This shift",
    // One the week on screen does not hold.
    anotherShift: "another shift",
    overlapRefused: "One person is on one job at a time. Change the hours or the day.",
    overlapsHeading: "Overlaps",
    issue: {
      duplicate: "That shift already exists.",
      overlap: (a: string, b: string, hours: string) =>
        `${a} and ${b} overlap during ${hours}.`,
      changed: "The schedule changed meanwhile. Close this and try again.",
    },
    refused: {
      started: (shift: string) =>
        `Someone has already clocked in on ${shift}, and this would change what allowed it.`,
      locked:
        "Someone has clocked in on this shift, so it cannot change. Correct its hours in Hours.",
      stale: "This shift changed meanwhile. Close this and try again.",
      changed: "This shift was changed on another screen.",
      gone: "This shift was removed on another screen.",
      userInactive: "That person is deactivated.",
      userAdmin: "That person is an admin, and an admin has no shifts.",
      jobArchived: "That job is archived.",
    },
    copyTitle: "Copy last week",
    copyExplain: (from: string, to: string) =>
      `Copies the shifts of the week of ${from} to the week of ${to}.`,
    copyCreate: (n: number) => (n === 1 ? "Create 1 shift" : `Create ${n} shifts`),
    copyNothing: "There is nothing to create.",
    // The week copied from holds no shift at all: why there is nothing, said in its place.
    copyNoSource: "That week has no shifts, so there is nothing to copy.",
    copyLeftOut: (n: number) =>
      n === 1 ? "1 shift is left out" : `${n} shifts are left out`,
    copyWillCreate: (n: number) =>
      n === 1 ? "1 shift will be created" : `${n} shifts will be created`,
    copyDone: (n: number) => (n === 1 ? "Created 1 shift." : `Created ${n} shifts.`),
    copyStale:
      "The schedule changed since this was shown. This is the copy as it would be now.",
    copyFailed:
      "We could not tell whether that went through. You can try the same copy again: nothing is copied twice.",
    undoCopy: (n: number) =>
      n === 1 ? "Undo copy of 1 shift" : `Undo copy of ${n} shifts`,
    undoEffect: (n: number) =>
      `${n === 1 ? "The 1 shift" : `All ${n} shifts`} this copy created will be removed, including any changed since.`,
    undoLocked: (n: number) =>
      `A copy of ${n === 1 ? "1 shift" : `${n} shifts`} cannot be undone: someone has clocked in on ${n === 1 ? "it" : "one of them"}.`,
    undone: (n: number) => (n === 1 ? "Removed 1 shift." : `Removed ${n} shifts.`),
    leftOut: {
      user_inactive: "deactivated person",
      user_admin: "an admin now, who has no shifts",
      job_archived: "archived job",
      duplicate: "already there",
      overlap: "would overlap",
      started: "someone has already clocked in that day",
    },
  },
  // What Today says of a person beside their name, as the phone's Crew tab words it.
  crewStatus: { break: "On a break", late: "Late" },
  // Today, where the office opens: what needs attention, who is where, and money.
  todayScreen: {
    title: "Today",
    attention: "Needs attention",
    attentionClear: "Nothing needs attention.",
    // The line under a job with no location, which the clock cannot find.
    onSchedule: "On this week's schedule",
    setLocation: "Set the location",
    setLocationOf: (job: string) => `Set the location of ${job}`,
    // The line under a person: the job, and since when their clock is open or from when
    // their shift is.
    openSince: (job: string, day: string) => `${job}, since ${day}`,
    shiftFrom: (job: string, start: string) => `${job}, shift from ${start}`,
    correct: "Correct",
    correctOf: (name: string) => `Correct ${name}'s time in Hours`,
    whatsApp: "WhatsApp",
    whatsAppOf: (name: string) => `Message ${name} on WhatsApp`,
    noNumber: "No number",
    more: (n: number) => (n === 1 ? "And 1 more" : `And ${n} more`),
    onTheClock: "On the clock now",
    // The section under the band, which has said "On the clock now" and the count.
    whoAndWhere: "Who and where",
    // A company with nobody but its admin and no job: what to do first.
    unbegun:
      "No crew and no jobs yet. Add the people who work for you, then a job for them.",
    addPeople: "Add people",
    addJob: "Add a job",
    // The next step from an empty band: who is planned.
    seeSchedule: "See the schedule",
    // The column of times, read by a screen reader only, and the time of who is on the
    // clock: of today, or with its day, which on a phone has a line of its own.
    time: "Time",
    since: (time: string) => `since ${time}`,
    sinceDay: (day: string, time: string) => `since ${day},\n${time}`,
    expected: "Expected",
    done: "Done for today",
    worked: (hours: string) => `${hours} worked`,
    money: "Money",
    // The title row's last figure, then the Money card's, each a link to its own list.
    owed: "Owed",
    overdue: "Overdue",
    drafts: "Drafts waiting",
    notInvoiced: "Complete, not invoiced",
    jobsCount: (n: number) => (n === 1 ? "1 job" : `${n} jobs`),
    asOf: (time: string) => `As of ${time}`,
  },
  // The privacy policy's and the terms' own frame; their words are legal-content.ts.
  legal: {
    // Over the list of a text's parts.
    onThisPage: "On this page",
    privacy: "Privacy policy",
    terms: "Terms of use",
    lastChanged: (day: string) => `Last changed ${day}`,
    draft:
      "Draft. These words have not been approved yet and may change before TRADER is released.",
    operator: "Who operates TRADER",
    operatorToCome: "The operator's legal name is still to be added to this draft.",
    contactToCome:
      "An address for questions about privacy is still to be added to this draft.",
  },
  // Settings, behind the person's name: the company, the time clock, and Me.
  settings: {
    title: "Settings",
    languageApplies:
      "It changes at once, on this browser only. There is nothing to save.",
    company: "Company",
    companyExplain: "These details print on every invoice.",
    companyName: "Company name",
    companyEmail: "Email",
    howToPay: "How to pay",
    howToPayHint: "A few lines, printed as typed under “How to pay” on every invoice.",
    terms: "Payment terms, in days",
    termsHint:
      "Days from the day an invoice is issued to the day it is due. 0 is due on receipt.",
    // What an invoice prints that the company has not given yet, as it is stored.
    missing: (address: boolean, phone: boolean, email: boolean) =>
      `No ${new Intl.ListFormat("en-GB", { type: "disjunction" }).format([
        ...(address ? ["address"] : []),
        ...(phone ? ["phone"] : []),
        ...(email ? ["email"] : []),
      ])} yet.`,
    missingPay: "Nothing under “How to pay” yet.",
    badTerms: "Enter a whole number of days from 0 to 365.",
    badPhone: "Enter a phone number WhatsApp can open, with its country code.",
    timezone: "Timezone",
    timezoneHint:
      "Shown, not changed here: the hours already recorded are placed on their days by it. Ask TRADER support to change it: support@jpteq.app",
    saveCompany: "Save company",
    clock: "Time clock",
    enforcement: "Schedule enforcement",
    enforcementIs: {
      on: `On: a person clocks in only on a shift of theirs, from ${EARLY_MINUTES} minutes before it starts.`,
      off: "Off: a person clocks in on any open job, at any time.",
    },
    enforcementTurnOn: "Turn enforcement on",
    enforcementTurnOff: "Turn enforcement off",
    enforcementEffect: {
      on: "From the next time each phone syncs, a person can clock in only on a shift of theirs. Anyone with no shift today will not be able to start the clock until the office adds one.",
      off: "From the next time each phone syncs, anyone can clock in on any open job at any time, with or without a shift.",
    },
    stamps: "Location stamps",
    stampsIs: {
      on: "On: each clock tap records where the phone is, and a tap away from the jobsite is flagged.",
      off: "Off: no clock tap records a location, and none is flagged for one.",
    },
    stampsTurnOn: "Turn location stamps on",
    stampsTurnOff: "Turn location stamps off",
    stampsEffect: {
      on: "From the next time each phone syncs, it asks for the phone's location and records it at each clock tap. People set to Off on their own row stay off.",
      off: "From the next time each phone syncs, no clock tap records a location. People set to On on their own row stay on.",
    },
    me: "Me",
  },
  // Invoices: a draft priced by the admin, issued once, void once.
  invoices: {
    title: "Invoices",
    explain:
      "A draft is yours to change. Issuing gives it the next number and freezes it; after that the only change is to void it.",
    newDraft: "New invoice",
    newDraftExplain: "Starts a draft. Nothing is sent.",
    job: "Job",
    chooseJob: "Choose a job",
    start: "Start draft",
    none: "No invoices yet.",
    number: "Number",
    customer: "Customer",
    total: "Total",
    // Before or under a draft's amount in the list: what it would come to, and not owed.
    comesTo: "total",
    // Under an invoice's amount in a narrow row of the list.
    owing: "owed",
    // An invoice's status, as contract/invoice-status.ts names it.
    status: {
      draft: "Draft",
      issued: "Issued",
      partly_paid: "Partly paid",
      paid: "Paid",
      overdue: "Overdue",
      void: "Void",
    },
    statusHeader: "Status",
    // Beside the status of an invoice something is owed on that no email has gone for.
    notSent: "Not sent",
    issuedOn: "Issued",
    due: "Due",
    dueOn: (day: string) => `Due ${day}`,
    // One English word for what a customer still owes, wherever it is said: the list's
    // column and filter, its band, an invoice's band and a job's table.
    balance: "Owed",
    presets: {
      all: "All",
      drafts: "Drafts",
      outstanding: "Owed",
      overdue: "Overdue",
      paid: "Paid",
    },
    noneHere: "No invoices to show.",
    truncated: (shown: number) =>
      `Showing the newest ${shown}. Older invoices are on each job's page.`,
    // The list's band, after what is owed.
    figures: { overdue: "Overdue", paidThisMonth: "Paid this month" },
    draftOf: (job: string) => `Draft — ${job}`,
    invoiceNo: (n: number) => `Invoice ${n}`,
    gone: "There is no invoice at this address",
    // The page as the customer reads it: an issued invoice, or a draft with its fields.
    page: {
      from: "From",
      billTo: "Bill to",
      draft: "Invoice",
      noNumber: "Gets its number when issued",
      issued: (day: string) => `Issued ${day}`,
      dueEmpty: "Empty: set from the payment terms",
      // After what the company has not given yet (settings.missing): the way to Settings.
      addThem: "Add them",
    },
    // Where an issued invoice stands: the step that is not a status too, and in a step's
    // place the one that comes next.
    sent: "Sent",
    next: {
      send: "Next: send it",
      record: "Next: record a payment",
    },
    by: (who: string, when: string) => `${who}, ${when}`,
    voidedBy: (who: string, when: string) =>
      `Voided by ${who}, ${when}. It keeps its number and its lines, and it cannot be issued again.`,
    lines: "Lines",
    description: "Description",
    quantity: "Quantity",
    unit: "Unit",
    price: "Price each",
    amount: "Amount",
    addLine: "Add a line",
    removeLine: (n: number) => `Remove line ${n}`,
    lineOf: (n: number, label: string) => `Line ${n}: ${label}`,
    noLines: "No lines yet. Add one, or copy a day's hours.",
    tax: "Tax",
    subtotal: "Subtotal",
    save: "Save draft",
    saved: "Draft saved.",
    unsaved: "Save the draft before issuing it.",
    notSaved: "Not saved yet.",
    leaveUnsaved: "This draft has changes that are not saved. Leave without saving them?",
    noLinesToIssue: "This draft cannot be issued until it has a line.",
    badQuantity: "Enter a quantity above zero.",
    badPrice: "Enter a price.",
    badTax: "Enter the tax as an amount, or 0.",
    tooLarge: "An amount on this invoice is too large to store.",
    draw: "This job's hours",
    drawExplain:
      "Copying a day adds a line with those hours as its quantity. The price is yours to type.",
    recordedOn: (hours: string, days: number, when: string) =>
      `${hours}\u00a0h recorded on ${days === 1 ? "1 day" : `${days} days`}, ${when}`,
    // Without the number where a day in the list has no hours yet: over it, days with hours are
    // counted.
    showDays: (n: number | null) => (n === null ? "Show all days" : `Show all ${n} days`),
    hoursOf: (quantity: string) => `${quantity}\u00a0h`,
    // Under a day: each place its hours are billed already, an invoice with how many of them
    // it holds, and the time they leave out.
    onThisDraft: "On this draft",
    onOtherDrafts: (n: number) => (n === 1 ? "On another draft" : `On ${n} other drafts`),
    onInvoice: (n: number, hours: string | null) =>
      hours === null ? `On invoice ${n}` : `On invoice ${n}: ${hours}\u00a0h`,
    stillOnTheClock: (n: number) =>
      n === 1
        ? "1 person is still on the clock. That time is not in these hours."
        : `${n} people are still on the clock. That time is not in these hours.`,
    add: "Copy hours",
    nothingToDraw: "This job has no hours yet.",
    issue: "Issue invoice",
    issueEffect: (total: string) =>
      `This invoice for ${total} takes the next number and can no longer be changed. Its lines and its tax are frozen as they are saved now.`,
    issued: (n: number) => `Issued as invoice ${n}.`,
    noSeries:
      "This company has no invoice number series yet. It is created when the company is set up.",
    removeDraft: "Delete draft",
    removeEffect:
      "This draft and its lines will be deleted. It has no number, so none is lost.",
    removed: "Draft deleted.",
    voidIt: "Void invoice",
    pdf: "Download PDF",
    sendHeading: "Email to the customer",
    sendExplain:
      "Sends this invoice as a PDF. Each send is kept here, whether it went or not.",
    sendTo: "Send to",
    // While it is on its way.
    sendingTo: (to: string) => `To ${to}`,
    send: "Send invoice",
    sendSent: "Sent.",
    sendFailed: "That did not go through. You can send it again.",
    noSends: "Not sent yet.",
    neverSent: "It was never sent.",
    sentTo: (to: string, by: string, at: string) => `Sent to ${to} by ${by}, ${at}`,
    failedTo: (to: string, by: string, at: string) =>
      `Not sent to ${to} (tried by ${by}, ${at})`,
    sendFailures: {
      mail_not_configured: "Email is not set up for this office yet. Nothing was sent.",
      recipient_not_allowed:
        "This system may not send to that address. Nothing was sent.",
      provider_refused:
        "The mail service refused the message. Check the address and send again.",
      provider_unreachable:
        "The mail service could not be reached. Send it again in a moment.",
    },
    pdfSaved: (filename: string) => `Saved ${filename}.`,
    voidEffect: (n: number) =>
      `Invoice ${n} will be marked void. It keeps its number and its lines, and it cannot be issued again.`,
    voided: "Invoice voided.",
    unknownOutcome:
      "We could not tell whether that went through. The invoice was read again: look at it, and trying again is safe.",
    changedMeanwhile:
      "This draft was changed on another screen, and was not issued. Look at it again, then issue it.",
    // The same, of a save: what was typed stays until the saved draft is loaded over it.
    changedNotSaved: "This draft was changed on another screen, and was not saved.",
    loadSaved: "Load the saved draft",
    loadSavedEffect: "The changes you have not saved here will be lost.",
    // A payment or an email sent again with something changed, after the first try's answer
    // was lost.
    firstTryStands:
      "The first try had already arrived and is listed here. What you changed after it was not taken.",
    reversed: "Payment reversed.",
    notReversed: {
      void: "This invoice is void, so its payments stay as they are.",
      already_reversed: "That payment is already reversed.",
      is_reversal: "A reversal cannot itself be reversed.",
      id_conflict: "That did not go through. Try again.",
    },
    isIssued: "This invoice is issued and can no longer be changed.",
    owed: "Owed",
    paid: "Paid",
    paidInFull: "Paid in full",
    payments: "Payments",
    noPayments: "No payment recorded yet.",
    // Under the title of Record a payment and of Send invoice, after the invoice and the
    // customer.
    stillOwed: (amount: string) => `${amount} owed`,
    owedBy: (amount: string, day: string) => `${amount}, due ${day}`,
    recordedBy: (who: string) => `Recorded by ${who}`,
    reversedMark: "Reversed",
    reversalMark: "Reversal",
    methods: {
      check: "Check",
      cash: "Cash",
      card: "Card",
      bank_transfer: "Bank transfer",
      other: "Other",
    },
    recordPayment: "Record a payment",
    // Under Method while it stands at the customer's last one; the method in its own
    // word, in lower case.
    lastMethod: (method: string) =>
      `Their last payment was by ${method}, so it is chosen.`,
    recordExplain:
      "A note of money the customer paid. TRADER takes no payment and moves no money.",
    paymentAmount: "Amount",
    paymentDay: "Paid on",
    paymentMethod: "Method",
    paymentNote: "Note (optional)",
    record: "Record payment",
    recordOf: (amount: string) => `Record payment of ${amount}`,
    recorded: "Payment recorded.",
    badAmount: "Enter the amount paid, above zero.",
    badDay: (today: string) => `That day has not come yet. Today is ${today}.`,
    overpaid: (owed: string) => `That is more than the ${owed} still owed.`,
    reverse: "Reverse",
    reverseOf: (amount: string) => `Reverse the payment of ${amount}`,
    reverseEffect: (amount: string) =>
      `The payment of ${amount} will be marked reversed and will no longer count. Both entries stay on the invoice.`,
    hasPayments:
      "A payment still stands against this invoice. Reverse it before voiding.",
  },

  // States every screen can be in
  loading: "Loading…",
  signInNotAdded: "No company has added this sign-in. Ask the office.",
  // The page a session that ended by itself leads to ((auth)/signed-out/page.tsx). `page` is
  // the page's own name, as its tab has it.
  signedOut: {
    title: "You are signed out",
    opens: (page: string) => `Sign in and ${page} opens again.`,
    opensWeek: (page: string) => `Sign in and ${page} opens again, on the same week.`,
    opensFilter: (page: string) =>
      `Sign in and ${page} opens again, with the same filter.`,
    opensPage: "Sign in and the page you were on opens again.",
    notSaved: "What you had typed was not saved.",
  },
  // The same page, for somebody signed in whom no company has added.
  notAdded: { title: "No company has added this sign-in", ask: "Ask the office." },
  signInNotSetUp: "Sign-in is not set up on this server.",
  // The sign-in page ((auth)/sign-in-frame.tsx) and its form (sign-in/sign-in-form.tsx):
  // one field for a mobile number or an email, then the code. The same thing has the same
  // name in the phone app (apps/mobile/src/i18n).
  signInForm: {
    // Google's own words for its button, which may be translated and not reworded
    // (developers.google.com/identity/branding-guidelines, read 2026-11-23).
    google: "Continue with Google",
    or: "or",
    googleRefused: "No company has added that Google account. Ask the office.",
    signingIn: "Signing you in…",
    gettingReady: "Getting sign-in ready…",
    notLoaded: "Sign-in could not load. Check your connection, then reload this page.",
    backToSignIn: "Back to sign-in",
    usePasskey: "Use a passkey",
    passkeyFailed: "That passkey did not work. Sign in with a code.",
    helper: "Enter your mobile number or email. We will send you a code.",
    address: "Mobile number or email",
    send: "Send me a code",
    sending: "Sending…",
    badAddress: "Enter a ten-digit mobile number or an email address.",
    codeTitle: "Enter the code",
    codeTexted: (number: string) => `We texted it to ${number}.`,
    codeEmailed: (address: string) => `We emailed it to ${address}.`,
    code: "Code",
    // Under the code's field: what it takes.
    codeDigits: (count: number) => `${count} digits`,
    checking: "Checking…",
    resend: "Send another code",
    codeResent: "We sent a new code.",
    resendIn: (seconds: number) => `Send another code in ${seconds} s`,
    change: "Use a different number or email",
    // The address the last code sign-in in this browser was for, offered by its ending.
    lastNumber: "Last time on this device you signed in with this number.",
    lastEmail: "Last time on this device you signed in with this email.",
    sendToNumber: (ending: string) => `Send a code to the number ending ${ending}`,
    sendToEmail: (ending: string) => `Send a code to the email ending ${ending}`,
    codeWrong: "That code did not work. Check it, or ask for a new one.",
    codeExpired: "That code has expired. Ask for a new one.",
    tooMany: "Too many tries. Wait a few minutes, then try again.",
    locked: "This sign-in is locked for now. Try again later, or ask the office.",
    failed: "That did not go through. Check your connection and try again.",
    unfinished: "Sign-in could not finish here. Ask the office.",
    trouble: "Trouble signing in?",
    troubleNoCode:
      "No code yet? Wait 30 seconds, then ask for a new one. You can also use your email if the office has it.",
    troubleNewDevice:
      "New phone, lost passkey, or Face ID not working? Sign in with a code. Then turn it on again.",
    troubleNeverInvited: "Never invited? Only the office can add you. Ask them.",
  },
  notPermitted: "Not permitted.",
  // A screen the API refused the person: what it is, and where theirs is.
  adminsOnly: "This screen is for the office's admins.",
  // A write refused with no better word, or one that got no answer and may have been made.
  requestFailed: "That may not have gone through. Trying again is safe.",
  noConnection:
    "No connection, so this was not sent. Try again once you are back online.",
  // Under a field the browser finds wrong as a form is sent, in place of its own bubble.
  fieldRefusal: {
    missing: "Fill this in.",
    email: "Enter an email address.",
    other: "This is not a value this field takes.",
  },
  // A form over a stored record, where another screen changed the same field meanwhile
  // (use-record-form.ts): under Save, then under each such field, which keeps what was typed.
  changedElsewhere: {
    nothingSaved:
      "Nothing was saved. What is marked above was changed on another screen. Look at it, then save again to keep your change.",
    // The same once the form is gone, beside what stands there now.
    late: "Nothing was saved: this was changed on another screen.",
    now: (value: string) => `Changed on another screen to: ${value}`,
    cleared: "Cleared on another screen.",
  },
  loadFailed: "This page did not load.",
  refreshFailed: (time: string) => `Could not refresh: this is as of ${time}.`,
  refreshing: (time: string) => `As of ${time} · checking`,
  loadFailedHelp: "Nothing was changed. Check the connection and try again.",
  tryAgain: "Try again",
  pageError: "Something went wrong on this page",
  pageErrorHelp: "Nothing was saved by the step that failed. Try again to carry on.",
  // What stands in for a page that could not be shown (status-screen.tsx).
  fallback: {
    notFoundCode: "Error 404",
    notFoundTitle: "We cannot find that page",
    notFoundBody:
      "The address may be mistyped, or the page may have moved. Nothing was changed.",
    // A public page that failed, in the owner's approved words.
    publicErrorBody: "Nothing was changed. Try again, or go back to the homepage.",
    goToToday: "Go to Today",
    goHome: "Go to the homepage",
    goBack: "Go back",
    tryAgain: "Try again",
    reference: "Reference",
  },
  cancel: "Cancel",

  // Editors and create forms
  details: "Details",

  // People
  emptyPeople: "Nobody has been invited yet.",
  addPerson: "Invite a person",
  invite: "Invite",
  name: "Name",
  role: "Role",
  status: "Status",
  edit: "Edit",
  // Asked before a panel, Settings or Me is left with something not saved.
  unsaved: {
    said: "What you changed here is not saved.",
    ask: "Discard it?",
    keep: "Keep editing",
    discard: "Discard",
  },
  close: "Close",
  emailTaken: "Another person already has that email.",
  phoneTaken: "Another person already has that mobile number.",
  // Who has it, when the list on screen shows them: the next step is their row.
  // The Demo company in production (packages/api, core/demo-door.ts).
  companyClosed: "This demo company cannot invite anyone.",
  mobileNumber: "Mobile number",
  addressNeeded: "Enter a mobile number or an email.",
  mobileNumberInvalid: "Enter a ten-digit United States or Canada number.",
  inviteAddressHint: "Give a mobile number, an email, or both.",
  inviteCodeHint: "They sign in with a code sent to whichever they type.",
  deactivate: "Deactivate",
  reactivate: "Reactivate",
  lastAdmin: "This is the last admin. Make someone else an admin first.",
  deactivatePersonEffect: (name: string) =>
    `${name} will not be able to sign in or send hours from their phone. Hours the office already has stay on record. Their coming shifts stay on the schedule, marked.`,
  unchanged: "No change.",
  // A customer's status has words of its own: in Spanish "cliente" is masculine where
  // "persona" is feminine.
  customerActive: "Active",
  customerDeactivated: "Deactivated",
  // Where a person's invitation stands (packages/api, contract/invitation.ts).
  invitationStatus: {
    not_sent: "Not sent",
    sent: "Sent · not verified",
    verified: "Verified",
  },
  deactivated: "Deactivated",
  roles: { admin: "Admin", worker: "Worker" },
  // A passkey in the office (clerk-passkeys.tsx): the offer on Today right after a code,
  // and the list in Settings.
  passkeys: {
    title: "Passkeys",
    explain:
      "A passkey signs you in to the office with this device's own lock, without a code. Your face or fingerprint never leaves the device.",
    offer:
      "Sign in faster next time: add a passkey, and this device's own lock signs you in without a code.",
    add: "Add a passkey",
    notNow: "Not now",
    added: "Passkey added. Next time, choose Use a passkey.",
    removed: "Passkey removed.",
    none: "No passkeys yet.",
    unnamed: "Passkey",
    addedOn: (day: string) => `Added ${day}`,
    lastUsed: (day: string) => `last used ${day}`,
    neverUsed: "never used",
    remove: "Remove",
    removeEffect: (name: string) =>
      `${name} will no longer sign you in. You can still sign in with a code, and add a passkey again.`,
    signInAgain: "Sign in again",
    failures: {
      sign_in_again:
        "Sign in again first: a passkey can be added or removed within ten minutes of signing in.",
      cancelled: "Nothing was changed.",
      exists: "This device already has a passkey for you.",
      unsupported: "This browser cannot use passkeys.",
      failed: "That did not go through. Try again.",
    },
  },
  // A person, opened from their row in a side panel.
  personPanel: {
    open: (name: string) => `Open ${name}`,
    makeAdmin: "Make an admin",
    makeAdminEffect: (name: string) =>
      `${name} will see and change everything in this office: everyone's hours, the schedule, invoices and this list. An admin does not clock in: their shifts from today on that have not started will be removed.`,
    // The answer to Make an admin: how many of their coming shifts went with it.
    madeAdmin: (n: number) =>
      n === 0
        ? "Saved. They had no coming shifts."
        : n === 1
          ? "Saved. 1 coming shift was removed."
          : `Saved. ${n} coming shifts were removed.`,
    // Make an admin refused: the person has time not ended.
    onTheClock:
      "They are on the clock. End their time in Hours, or have them clock out, first.",
    makeWorker: "Make a worker",
    makeWorkerEffect: (name: string) =>
      `${name} will no longer open this office: only their own week, their hours and Me.`,
    ownRole: "Your own role is changed by another admin.",
    location: "Location stamps",
    locationExplain:
      "Whether their clock taps record where the phone is. “As the company” follows the setting for everyone.",
    locationAs: { company: "As the company", on: "On", off: "Off" },
    // Following the company's setting, and what that is.
    asCompany: (on: boolean) => `As the company: ${on ? "on" : "off"}`,
    changeLocation: "Change location stamps",
    turnOn: "Turn on",
    turnOff: "Turn off",
    // A worker's only: the office turns the clock by notification on and off, and is not
    // told what the phone answered. These words change only with the owner's approval;
    // i18n.test.ts keeps the word rules off `arrivalExplain`.
    arrival: "Clock by notification",
    arrivalExplain:
      "Whether their phone offers the clock when they reach or leave a scheduled jobsite. Their phone asks them before it starts.",
    // The two groups of what is known of a person.
    signingIn: "Signing in",
    whatTheyCanDo: "What they can do",
    contactNumber: (number: string) => `Contact: ${number}`,
    noNumber: "No number on record.",
    whileDeactivated: "Reactivate this person first to change this.",
    theirWeek: "Their week in Hours",
    invitation: "Invitation",
    invitationExplain:
      "They have not signed in yet. Send them where to get the app: the message is written, in English and Spanish, ready to send with the buttons below.",
    invitedOn: (day: string) => `Invited ${day}`,
    sendByWhatsApp: "Send by WhatsApp",
    sentIt: "I sent it",
    // What pressing it did, and what comes next.
    markedSent: "Marked as sent. It reads verified once they sign in.",
    // Said once, where the invite form was, over the ways to send the message.
    invitedNote: (name: string) =>
      `${name} is invited. Now tell them where to get the app.`,
    sendByEmail: "Send by email",
    emailGoesTo: (email: string) =>
      `By email, TRADER sends the same message to ${email}.`,
    emailed: (email: string) => `Sent to ${email}.`,
    byWhatsApp: (by: string, at: string) => `By WhatsApp from ${by}, ${at}`,
    copiedBy: (by: string, at: string) =>
      `Copied by ${by}, ${at}, not\u00a0yet\u00a0sent`,
    openedBy: (by: string, at: string) =>
      `Opened in WhatsApp by ${by}, ${at}, not\u00a0yet\u00a0sent`,
    byEmail: (by: string, at: string) => `By email, sent by ${by}, ${at}`,
    emailNotSent: (by: string, at: string) => `Email not sent (tried by ${by}, ${at})`,
    refused: {
      id_conflict: "That did not go through. Try again.",
      deactivated: "They are deactivated. Nothing was sent.",
      signed_in: "They have already signed in. Nothing was sent.",
      no_email: "They have no email on record.",
      no_number: "They have no sign-in number on record.",
      no_link: "This server has no address of its own to link to. Nothing was sent.",
      too_many: "That is enough email for one day. Send it again tomorrow.",
      company_closed: "This demo company cannot invite anyone.",
    },
    copyInvitation: "Copy the message",
    copied: "Copied. Paste it into a WhatsApp message to them, then press I sent it.",
    opened: "When it has gone in WhatsApp, press I sent it.",
    // The addresses a worker signs in with, changed by the office (people.setEmail,
    // people.setSignInPhone).
    addressesExplain:
      "What they type to sign in. Leave one empty to take it away: one of the two always stays.",
    adminAddresses:
      "An admin's sign-in addresses are not changed here. Ask TRADER support: support@jpteq.app",
    signInNumberField: "Sign-in number",
    changeEmail: "Change the email",
    changeNumber: "Change the sign-in number",
    changeEffect: (name: string, address: string) =>
      `Whoever has ${address} will be able to sign in as ${name}. ${name} is signed out everywhere and signs in again with it.`,
    // The address typed is the one already there: saving it signs nobody out unless their
    // sign-in has to be corrected.
    sameEffect: (name: string, address: string) =>
      `${name} already has ${address}. This checks that their sign-in matches it. If it does not, it is corrected, and they are signed out everywhere.`,
    removeEffect: (name: string, address: string) =>
      `${name} will no longer sign in with ${address}, and is signed out everywhere.`,
    addressChanged: "Changed. They are signed out, and sign in with it from now on.",
    addressMatched:
      "Their sign-in now matches this. They are signed out, and sign in again with it.",
    emailInvalid: "Enter an email address, or leave it empty to take it away.",
    // The invite form's refusal too, which names who has the address.
    emailTakenBy: (name: string) =>
      `${name} already has that email. Nothing was changed.`,
    phoneTakenBy: (name: string) =>
      `${name} already has that mobile number. Nothing was changed.`,
    addressRefused: {
      admin:
        "An admin's sign-in addresses are not changed here. Ask TRADER support: support@jpteq.app",
      deactivated: "They are deactivated. Nothing was changed.",
      last_address:
        "They need one address to sign in with. Give them the other one first.",
      email_taken: "Another person already has that email.",
      phone_taken: "Another person already has that mobile number.",
      address_held: "That address cannot be used. Nothing was changed.",
      no_login:
        "This person has no sign-in to change yet. It can be changed once they have signed in.",
      company_closed: "This demo company cannot change anyone's address.",
    },
    // For a phone that was lost while its number stays (people.signOutEverywhere).
    signOutEverywhere: "Sign out everywhere",
    signOutEffect: (name: string) =>
      `${name} is signed out of every phone and browser within a minute, and signs in again with the same address. Nothing they recorded is lost.`,
    signedOut: "Signed out everywhere. They sign in again with the same address.",
    signOutFailed:
      "That may not have gone through: they may still be signed in. Trying again is safe.",
    signOutRefused: {
      admin: "An admin is not signed out from here.",
      deactivated: "They are deactivated. Nothing was changed.",
      no_login: "They have no sign-in, so nobody is signed in as them.",
      company_closed: "This demo company cannot sign anyone out.",
    },
    addressWas: {
      email: {
        given: (to: string, by: string, at: string) =>
          `Email ${to} given by ${by}, ${at}`,
        changed: (from: string, to: string, by: string, at: string) =>
          `Email changed from ${from} to ${to} by ${by}, ${at}`,
        removed: (from: string, by: string, at: string) =>
          `Email ${from} taken away by ${by}, ${at}`,
      },
      sign_in_phone: {
        given: (to: string, by: string, at: string) =>
          `Sign-in number ${to} given by ${by}, ${at}`,
        changed: (from: string, to: string, by: string, at: string) =>
          `Sign-in number changed from ${from} to ${to} by ${by}, ${at}`,
        removed: (from: string, by: string, at: string) =>
          `Sign-in number ${from} taken away by ${by}, ${at}`,
      },
    },
  },
  // Hours narrowed to one person, from their panel.
  onlyPerson: (name: string) => `Only ${name}.`,
  showEveryone: "Show everyone",

  // Customers
  emptyCustomers: "No customers yet.",
  addCustomer: "Add customer",
  addCustomerPrinted: "Printed on their invoices, except the notes",
  customerAdded: (name: string) => `${name} added.`,
  // How many jobs a customer has in the list, spoken: a link to them.
  jobsOf: (n: number, customer: string) =>
    n === 1 ? `1 job of ${customer}` : `${n} jobs of ${customer}`,
  address: "Address",
  phone: "Phone",
  companyPhoneHelp:
    "The crew messages the office on WhatsApp at this number. Include the country code; a number without one is read as a United States number.",
  notes: "Notes",
  jobsUnarchived: (n: number) =>
    `${n === 1 ? "1 of this customer's jobs is" : `${n} of this customer's jobs are`} not archived. Archive ${n === 1 ? "it" : "them"} first.`,
  deactivateCustomerEffect:
    "No new job can be added for this customer. Its past jobs stay.",

  remove: "Remove",

  // Jobs
  jobForm: {
    open: (name: string) => `Open ${name}`,
    editShort: "Edit",
    edit: (name: string) => `Edit ${name}`,
    openPage: "Open the job page",
    // Its button shows "Change" alone.
    changeStatus: "Change the job's status",
    notLoaded: "This job did not load.",
    // A job set to a status the list does not show: said in its panel, by the words of the
    // statuses themselves.
    leftList: {
      gone: (shown: string) => `It is no longer under ${shown}.`,
      show: "Show it under All",
    },
    added: (name: string) => `${name} added.`,
    newCustomer: "+ A new customer",
    newCustomerName: "New customer's name",
    hoursWeek: "Hours this\u00a0week",
    hoursToDate: "Hours to\u00a0date",
    // The same two in a narrow row's one line, each figure with its unit.
    weekSoFar: (hours: string) => `${hours} this week`,
    toDateSoFar: (hours: string) => `${hours} to date`,
    notes: "Notes for the crew",
    notesHint: "The crew sees these on their phones, on the job's card.",
    location: "Location (optional)",
    locationHint:
      "Left empty, the address is looked up when you save. To correct it, paste the coordinates from a map, like 41.8240,\u00a0-71.4128, or a maps address that shows them.",
    locationFromCrew:
      "An admin can also set it from the phone's Crew tab, standing at the jobsite.",
    locationProblem: {
      empty: "Paste the coordinates, or leave the location empty.",
      short_link:
        "A short maps link hides the coordinates. Open it, press and hold the place on the map, and copy the two numbers it shows.",
      unreadable:
        "That is not a pair of coordinates or a maps address that shows them. It looks like 41.8240,\u00a0-71.4128.",
      out_of_range: "Those numbers are not a place: check the coordinates.",
    },
    badRadius: `Enter the radius in whole meters, from ${MIN_JOBSITE_RADIUS_M} to ${MAX_JOBSITE_RADIUS_M}.`,
    // What a save found for the address (job.create, job.update).
    found: (address: string) => `Found: ${address}`,
    approximate: "Approximate",
    approximateHint: "Google matched part of the address or its area, not the building.",
    checkPin: "Check the pin on Google Maps",
    notFound:
      "The address was not found. Paste a link, or set the location from the phone at the jobsite.",
    // Said in the job's form, and in the list after a job is added from it.
    noAnswer:
      "Google did not answer, so the location is not set. Save this job again later.",
  },
  // One job's own page.
  jobPage: {
    gone: "There is no job at this address",
    thisWeek: "This week",
    toDate: "To date",
    steps: "Where this job stands",
    step: {
      // A shift today or later (job.read): a week's past shifts do not count.
      scheduled: "Shifts ahead",
      hoursRecorded: "Hours recorded",
      invoiced: "Invoiced",
      paid: "Paid",
    },
    // The step that comes next, in the step's place.
    next: {
      scheduled: "Next: a shift",
      hoursRecorded: "Next: the crew's hours",
      invoiced: "Next: invoice it",
      paid: "Next: the payment",
    },
    // A step as a screen reader hears it.
    done: (step: string) => `Done: ${step}`,
    notYet: (step: string) => `Not yet: ${step}`,
    noHoursYet: "No hours yet.",
    drafts: (n: number, total: string) =>
      `${n === 1 ? "1 draft" : `${n} drafts`}, total ${total}`,
    owedOne: (amount: string, invoice: string) => `Owed: ${amount} on ${invoice}`,
    owedMany: (amount: string, n: number) => `Owed: ${amount} on ${n} invoices`,
    schedule: "Schedule",
    createInvoice: "Create invoice",
    openDraft: "Open its draft",
    noHoursClosed: "No hours were recorded on this job, so there is nothing to invoice.",
    waitingForHours: "Hours appear here once the crew clocks in on this job.",
    people: "People",
    onItNow: "On it now",
    scheduledThisWeek: "Scheduled this week",
    noPeople: "Nobody is scheduled on this job this week, and nobody has hours on it.",
    noInvoices: "No invoices for this job yet.",
    location: "Location",
    noLocationYet: "No location yet.",
    setLocation: "Set the location",
    locationIs: (pair: string, radius: number) => `${pair}, within ${radius} m`,
    // Where the location came from (jobs.location_source).
    locationFrom: {
      google: "Found by Google from the address",
      pasted: "Pasted in the office",
      phone: "Set from the phone, standing at the jobsite",
    },
    checkPin: "Check the pin on Google Maps",
    none: "None",
    openJob: (name: string) => `${name}: where the job stands`,
  },
  emptyJobs: "No jobs to show.",
  noJobsYet: "No jobs yet.",
  // An empty list's way on: named apart from the header's button beside it.
  // The way out of a filter that leaves nothing.
  showAll: "Show all",
  addJob: "Add job",
  job: "Job",
  customer: "Customer",
  chooseCustomer: "Choose a customer",
  radiusM: "Radius (m)",
  show: "Show",
  allJobs: "All",
  jobStatus: { open: "Open", complete: "Complete", archived: "Archived" },

  // The name of a table's column that holds two facts, the second under the first: a list in
  // a window without the room for both (data-table.tsx).
  both: {
    jobAddress: "Job, address",
    nameAddress: "Name, address",
    phoneEmail: "Phone, email",
    nameEmail: "Name, email",
    customerJob: "Customer, job",
    numberDue: "Number, due",
  },
  saveDetails: "Save details",
  setStatus: "Set status",
  archiveJobEffect:
    "The job leaves the phones' job list and nobody can be scheduled on it. Its hours and invoices stay.",
  customerInactive: "That customer is deactivated.",
  customerInactiveOnStatus:
    "This customer is deactivated. Reactivate them, or move the job to another customer first.",
  hasInvoices: "This job has invoices; its customer can no longer change.",
  archivedNote:
    "Archived jobs leave the phones' job list on the next sync; anyone still on the clock there can still clock out.",
  person: "Person",
  chooseJob: "Choose a job",
  planFrom: "From",
  planThrough: "Through",
  date: "Date",

  // Hours
  hoursRange: "Choose up to 31 days, the first no later than the last.",
  emptyHours: "No hours are recorded for this person on these days.",
  // Running since the day on screen, and since another, which is a link.
  hoursOpenHere: "They cannot clock in again until that time is ended or corrected.",
  hoursOpenSince: (day: string) =>
    `Still on the clock since ${day}. They cannot clock in again until that time is ended or corrected.`,
  sessionCounts: {
    eligible: "Counts",
    voided: "Voided",
  },
  // The cell says it whole: a narrow row shows no column heading.
  flags: "Flags",
  // What a day's one mark is read as: how many, then each by name.
  flagCount: (n: number, names: string) =>
    n === 1 ? `1 flag: ${names}` : `${n} flags: ${names}`,
  entryTypes: {
    started: "Clock in",
    paused: "Break start",
    resumed: "Break end",
    ended: "Clock out",
    voided: "Void",
  },
  // The day panel: a person's day, entry by entry.
  dayOf: (name: string, day: string) => `${name}, ${day}`,
  entryWas: (time: string) => `Was ${time}`,
  entryBy: (name: string) => `Recorded by ${name}`,
  entryReceived: (when: string) => `received ${when}`,
  noLocation: "No location",
  offSite: "Off-site",
  previewWorked: (worked: string) => `These times give ${worked} worked.`,
  previewOpen: (worked: string) =>
    `These times give ${worked} worked so far, with no clock out.`,
  previewNone: "Enter every time, in order, to see the hours they give.",
  entryVoids: "Voids this time",
  // A flag's name: whole in the count's tooltip, and in a line of flags with a capital on the
  // first alone (status-badge.tsx).
  reasonTags: {
    offline: "Sent later",
    corrected: "Corrected",
    user_timed: "Entered by hand",
    location: "Location",
    clock_skewed: "Phone clock off",
    unscheduled: "Not on the schedule",
    // The marks: what a stretch from clock in to clock out holds, breaks included.
    ended_on_break: "Clocked out on a break",
    long_stretch: `Over ${LONG_STRETCH_HOURS} hours on the clock`,
  },
  // Under the hours themselves, where they are read (hours-screen.tsx): how they add up.
  reconRules:
    "A day's time on a job is added up first, then rounded to the hundredth of an hour.",
  workDatesIn: (zone: string) => `Work dates in ${zone}.`,
  noHoursYet: "No hours have ended on these days yet.",
  hoursValue: (hours: string) => `${hours}\u00a0h`,
  emptyReconciliation: "No hours are recorded on these days. Choose other dates above.",

  // Correcting hours
  correct: "Correct",
  correctionOf: (job: string, started: string) => `Correct ${job}, ${started}`,
  correctionExplain:
    "Change a time or the job, or add an entry that is missing. Each change is a new entry and counts at once.",
  // A clock out nobody recorded, asked for by itself.
  correctionStop: "Type when they stopped. Nothing is filled in for you.",
  addEntry: "Add an entry",
  addedEntryType: (n: number) => `Entry ${n}`,
  addedEntryTime: (n: number) => `Entry ${n} time`,
  saveCorrection: "Save correction",
  correctionSaved: "Saved.",
  // Hours whose clock in was typed on another day than the panel's: the day, with its year.
  correctionSavedOn: (day: string) => `Saved on another day: ${day}.`,
  // A correction whose editor was closed before the answer: refused, with the refusal's own
  // sentence after it, and never answered at all.
  correctionNotSaved: (why: string) => `Not saved. ${why}`,
  correctionUnknown:
    "We could not tell whether that went through. Look at the day's hours before you try again.",
  correctionBadTime:
    "Enter a date from 2000 to 2099 and a time. A time the clocks skipped that day cannot be used.",
  correctionTooMany: "At most 20 changes at a time. Save some, then make the rest.",
  correctionUnsent:
    "We could not tell whether that went through. Try again: the same correction is sent, so it cannot be recorded twice.",
  correctionChanged:
    "These hours changed since they were shown. They have been refreshed: check them, then correct them again.",
  voidSession: "Void this time",
  voidSessionEffect:
    "This time will no longer count. If it is still on the clock, it is clocked out first. Its entries stay on record.",
  addMissingHours: "Add missing hours",
  missingHoursExplain:
    "Hours nobody recorded: a clock in and, when it is known, the clock out. They count at once, flagged as entered by hand.",
  // Right after what those times give.
  missingNoBreak: "No break is recorded with them.",
  // The form opened on the person's shift of that day.
  missingFromShift: "Filled in from their shift that day. Change what differs.",
  missingClockIn: "Clock in",
  missingClockOut: "Clock out (optional)",
  addHours: "Add hours",
  // One sentence per answer of labor.correct (labor/correct.ts); hours/day-panel.tsx holds this
  // list to the server's codes.
  correctionRejected: {
    no_open_session:
      "They were not on the clock at that time for one of these entries. Check the times.",
    session_already_open:
      "They are already on the clock at that time. End or correct that time first.",
    not_paused: "A break end needs a break start before it.",
    already_paused: "They are already on a break at that time.",
    target_missing:
      "These hours changed since they were shown. Show them again, then correct them.",
    target_is_correction:
      "These hours changed since they were shown. Show them again, then correct them.",
    correction_of_void: "A void cannot be corrected.",
    correction_type_mismatch:
      "These hours changed since they were shown. Show them again, then correct them.",
    correction_job_mismatch: "Only a clock in can move to another job.",
    void_target_not_started:
      "These hours changed since they were shown. Show them again, then correct them.",
    already_voided: "This time is already voided.",
    breaks_following_event:
      "That time would put an entry out of order with the ones after it. Change those in the same correction.",
    correction_superseded:
      "These hours changed since they were shown. Show them again, then correct them.",
    correction_moves_session:
      "That time would move an entry into another stretch on the clock. Keep it between its own clock in and clock out.",
    job_id_mismatch: "An added entry must be on the same job as the rest of that time.",
    id_conflict: "That did not go through. Nothing was saved. Save again.",
    time_in_future: "One of these times has not happened yet.",
    correction_stale:
      "These hours changed since they were shown. They have been refreshed: check them, then correct them again.",
    void_leaves_session_open:
      "This time is still on the clock, so voiding it alone would leave them clocked in. Refresh, then void it again.",
    admin_session_open:
      "This person is an admin and does not clock. Add their hours with both a clock in and a clock out.",
  },

  // The Hours screen as a week: people by days, the steps from one week to the next, who is
  // still on the clock, and the export's dialog.
  week: {
    thisWeek: "This week",
    dates: "Dates",
    // What opens the two dates in a window with no room for them.
    otherDates: "Other dates",
    // The band's fact: the server's sum for the dates shown, with Flagged only on too.
    recorded: "Recorded",
    flaggedOnly: "Flagged only",
    show: "Show these dates",
    caption: (range: string) => `Hours by person and day, ${range}`,
    listCaption: (range: string) => `Hours by person, date and job, ${range}`,
    total: "Total, h",
    allPeople: "Everyone",
    openDay: (name: string, day: string) => `${name}, ${day}: open the entries`,
    // A day with nothing recorded, drawn as a plus.
    openBlank: (name: string, day: string) => `${name}, ${day}: no hours, open the day`,
    // Over the table: a clock left open on an earlier day.
    openHeading: "Still on the clock",
    openSince: (name: string, job: string, day: string) =>
      `${name} at ${job}, since ${day}`,
    openExplain: "No clock-out yet, so this time is in no figure below.",
    // Under it, in one line: who is at work today, each name and its job a button.
    nowHeading: "On the clock now:",
    nowAt: (name: string, job: string) => `${name} at ${job}`,
    nowExplain: "This time is in no figure yet.",
    stillOpenBadge: "on the clock",
    emptyFlagged: "Nothing is flagged on these days.",
    // The same beside the box that says whose clock was left open.
    nothingElseFlagged: "Nothing else is flagged on these days.",
    // A person's day: where it stands among the days that ask for a look, the way to the
    // next of them, what they have in all on the dates shown, and what was planned.
    flaggedDay: (n: number, of: number) => `flagged day ${n} of ${of}`,
    previousFlagged: "Previous flagged day",
    nextFlagged: "Next flagged day",
    correctFrom: (time: string) => `Correct from ${time}`,
    totalOn: (range: string) => `Total, ${range}:`,
    // The pane at rest: the days that ask for a look, and under them those that do not.
    asksForLook: "Asks for a look",
    askingDays: (n: number, range: string) =>
      `${n} ${n === 1 ? "day" : "days"}, ${range}`,
    sentLaterOnly: (n: number) =>
      n === 1
        ? "1 more day was only sent later, from the phone. Nothing to do there."
        : `${n} more days were only sent later, from the phone. Nothing to do there.`,
    planned: (hours: string) => `Planned: ${hours}`,
    plannedNone: "Planned: no shift this day.",
    // Under the week: what the mark in a cell says, and how many days have none though they
    // hold a flag, each one person's day.
    flagsLine: (sentLater: number) =>
      "Every entry counts. A flag with a number asks for a look." +
      (sentLater === 0
        ? ""
        : sentLater === 1
          ? " 1 more day was only sent later, from the phone; the day says which entries."
          : ` ${sentLater} more days were only sent later, from the phone; the day says which entries.`),
    // A company with no active worker, and nobody with hours: the way on is People.
    noCrew:
      "There is no active crew, so there are no hours to show. Add the people who work for you.",
    export: "Export for payroll",
    exportTitle: "Export hours for payroll",
    exportTotal: (hours: string) => `${hours}\u00a0h in all`,
    exportFlagged: (n: number) =>
      n === 0
        ? "No entries ask for a look."
        : n === 1
          ? "1 entry asks for a look."
          : `${n} entries ask for a look.`,
    exportOpen: (n: number) =>
      n === 0
        ? "Nobody is still on the clock."
        : n === 1
          ? "1 person is still on the clock. That time is not in the file."
          : `${n} people are still on the clock. That time is not in the file.`,
    exportHolds:
      "One row per person, day and job, with each row's flags. Hours only: no rates and no pay. Nothing is frozen: the same dates later give the hours as they are then.",
    download: "Download CSV",
    exportNothing:
      "No hours are recorded on these days, so there is nothing to download.",
    downloaded: (filename: string) => `Saved ${filename}.`,
    exportFailed: "The file could not be made. Check the connection and try again.",
  },

  hours: "Hours",
  timesIn: (zone: string) => `Times in ${zone}.`,
  worked: "Worked",
  breaks: "Breaks",
  stillOpen: "Still on the clock",
  duration: (h: number, m: number) =>
    `${h}\u00a0h\u00a0${String(m).padStart(2, "0")}\u00a0min`,

  // Me
  adminAddressesCaption: "Ask TRADER support to change it: support@jpteq.app",
  signInNumber: "Sign-in number",
  signInNumberCaption: "Your sign-in code is sent here. The office changes it.",
  save: "Save",
  // What a fact's own button shows; its name goes on to say of what.
  change: "Change",
  saved: "Saved.",
};

export type Catalog = typeof en;
