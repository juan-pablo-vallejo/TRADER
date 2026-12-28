// Every string a person reads on the phone, as one typed shape: each goes through the i18n
// layer with an English and a Spanish entry. A catalog is a plain object of this type, so a
// key missing from either language does not compile, and a test holds the two to the same
// keys with nothing left blank (test/i18n.test.ts). No library: two objects.
export type Catalog = {
  // A write in flight: the act named, never "Loading…".
  saving: string;
  retry: string;
  // Every sheet from the bottom of the screen (ui/sheet.tsx), and the toast.
  sheet: {
    // Its X, as a screen reader says it.
    close: string;
    // Leaving a form with something changed in it asks once, and the two answers.
    ask: string;
    keep: string;
    discard: string;
    // The same where a try got no answer, and it may have been saved.
    askUnknown: string;
    leave: string;
    // After why a save was not made, where the sign-in ended: the form is as it was left.
    kept: string;
    // Before it over a form that offers the way back in itself (ui/sign-in-act.tsx).
    signInEnded: string;
    // A form's way out, beside its act.
    cancel: string;
  };
  // The sign-in screen (ui/phone-sign-in.tsx, sign-in-steps.ts). The same thing has the
  // same words as the office's form (apps/web/src/app/i18n, signInForm).
  signIn: {
    title: string;
    // Under the field.
    helper: string;
    // Above the field: Google's own words for its button (Apple's button brings its own), and
    // the phone's lock.
    google: string;
    or: string;
    keySignIn: (name: string) => string;
    address: string;
    send: string;
    sending: string;
    badAddress: string;
    codeTitle: string;
    codeTexted: (number: string) => string;
    // The address follows, on a line of its own.
    codeEmailed: string;
    code: string;
    // At the code's label.
    digits: (count: number) => string;
    checking: string;
    submit: string;
    resend: string;
    resendIn: (seconds: number) => string;
    change: string;
    // The address the last code sign-in on this phone was for, offered again.
    lastNumber: string;
    lastEmail: string;
    sendToNumber: (number: string) => string;
    // The email on a line of its own.
    sendToEmail: (email: string) => string;
    // Said once another code has gone out.
    codeResent: string;
    notAdded: string;
    // An Apple account no login holds: Hide My Email sends an address nobody added. The
    // Settings path and its words are Apple's (support.apple.com/en-us/102571 and
    // es-us/102571, read 2026-11-26).
    notAddedApple: string;
    // The phone's Face ID or fingerprint key signs nobody in any more.
    keyGone: (name: string) => string;
    codeWrong: string;
    codeExpired: string;
    tooMany: string;
    locked: string;
    failed: string;
    trouble: string;
    troubleNoCode: string;
    troubleNewPhone: string;
    troubleNeverInvited: string;
    // The Demo company's way in, with no text message.
    demo: string;
    demoHelp: string;
    demoPhone: string;
    demoCode: string;
    demoSubmit: string;
    badDemo: string;
    back: string;
    // A build with no way to sign in yet: said, never an empty screen.
    unavailable: string;
    // The development stand-in for the provider (sign-in-provider.ts): never in a release.
    developmentOnly: string;
  };
  // Face ID or fingerprint sign-in (biometrics.ts): its name on this phone, the offer after a
  // code sign-in (app/biometric-offer.tsx), and its switch in Me.
  biometric: {
    names: { faceId: string; touchId: string; fingerprint: string };
    offerTitle: string;
    offerBody: (name: string) => string;
    prompt: string;
    turnOn: (name: string) => string;
    turningOn: string;
    notNow: string;
    failed: string;
    meLabel: (name: string) => string;
    // Under Me's switch, the first word where it stands.
    meOn: string;
    meOff: string;
    meKept: string;
  };
  // A worker's tabs are Today, Week and Me; an admin's Today, Schedule, Invoices, Crew, Me.
  tabs: {
    today: string;
    week: string;
    schedule: string;
    invoices: string;
    crew: string;
    me: string;
  };
  // An admin's screen with no connection, showing the last answer it kept and its time
  // (admin/kept.ts): with the day too when that answer is not today's.
  kept: {
    // Why the answer shown is an older one, or there is none, on a phone that has a connection;
    // on one that has none it is sync.offline.
    noAnswer: string;
    // When that answer arrived: today, or on another day.
    stood: (time: string) => string;
    stoodOn: (day: string, time: string) => string;
    // After it, on a phone with no connection.
    readsAgain: string;
    // After `noAnswer`, where this phone keeps no answer to show.
    nothing: string;
    // Over a button that changes something, greyed on a phone with no connection; and on one
    // the office's system did not answer.
    needsConnection: string;
    needsAnswer: string;
  };
  // Schedule, admins only: the crew's week a day at a time (app/(tabs)/schedule.tsx). A
  // change is said in a toast with Undo, in the office's words (apps/web's schedule).
  schedule: {
    title: string;
    offline: string;
    previousWeek: string;
    nextWeek: string;
    // Under the week, and after a day of the strip as a screen reader says it.
    shifts: (count: number) => string;
    today: string;
    // An empty day: what it is, and the next step.
    empty: (day: string) => string;
    // Any day but today, which has Crew's own words.
    addOn: (day: string) => string;
    started: string;
    // Of the person, not of the shift: the office's own word for them.
    deactivated: string;
    shiftOf: (name: string) => string;
    day: string;
    save: string;
    remove: string;
    lockedExplain: string;
    endEarlyAt: string;
    endEarly: string;
    endedEarly: string;
    notAfterStart: string;
    unchanged: string;
    did: {
      added: (name: string, day: string) => string;
      moved: (name: string, day: string) => string;
      // Until the week is read again; and then with the hours it holds, a range as
      // `today.shiftHours` writes it.
      edited: (name: string) => string;
      changed: (name: string, hours: string) => string;
      removed: (name: string, day: string) => string;
    };
    undo: string;
    undoing: string;
    undoneChange: string;
    undoneAdd: string;
    notUndone: (why: string) => string;
    // A save stopped by what somebody else changed meanwhile, and at each field both
    // changed, what it is stored as now.
    notSaved: (why: string) => string;
    changedTo: (value: string) => string;
  };
  // Invoices, admins only: the list, one invoice, Email to customer and Record a payment
  // (app/(tabs)/invoices/index.tsx and [id].tsx), in the office's words (apps/web's
  // invoices). What an invoice itself says (its lines) is the office's English.
  invoices: {
    title: string;
    // The band's fact: the office's figures above its list. The first is the word after the
    // sum, which stands apart as a figure.
    outstanding: string;
    overdue: (amount: string) => string;
    nothingOwed: string;
    offline: string;
    // None yet: where invoices come from.
    empty: string;
    truncated: (shown: number) => string;
    number: (n: number) => string;
    status: {
      draft: string;
      issued: string;
      partly_paid: string;
      paid: string;
      overdue: string;
      void: string;
    };
    notSent: string;
    // The word after what a draft comes to, as `outstanding` is after what is owed.
    draftTotal: string;
    // After an invoice's number or its amount, inside a line.
    dueOn: (day: string) => string;
    // One invoice.
    back: string;
    invoiceOffline: string;
    draftHere: string;
    voidHere: string;
    customer: string;
    job: string;
    issued: string;
    due: string;
    lines: string;
    lineOf: (quantity: string, price: string) => string;
    subtotal: string;
    tax: string;
    total: string;
    owed: (amount: string) => string;
    paidInFull: string;
    payments: string;
    noPayments: string;
    paymentLine: (amount: string, day: string, method: string) => string;
    reversal: string;
    reversed: string;
    sends: string;
    noSends: string;
    neverSent: string;
    sentTo: (to: string, day: string, time: string) => string;
    failedTo: (to: string, day: string, time: string) => string;
    pdf: string;
    pdfOpening: string;
    pdfFailed: string;
    // Email to customer.
    email: string;
    emailOf: (n: number) => string;
    emailExplain: string;
    sendTo: string;
    send: string;
    sending: string;
    sent: (to: string) => string;
    badAddress: string;
    sendProblem: {
      mail_not_configured: string;
      recipient_not_allowed: string;
      provider_refused: string;
      provider_unreachable: string;
      not_issued: string;
      void: string;
      // Changed after an earlier try that had arrived: that one stands.
      id_conflict: string;
      // On record as failed.
      not_sent: string;
      // No answer came: whether it went is not known.
      failed: string;
    };
    // Record a payment.
    pay: string;
    payOf: (n: number) => string;
    payExplain: string;
    amount: string;
    paidOn: string;
    earlierDay: string;
    laterDay: string;
    method: string;
    // Under Method while it stands at the customer's last one: the method's own word, in
    // lower case.
    lastMethod: (method: string) => string;
    methods: {
      check: string;
      cash: string;
      card: string;
      bank_transfer: string;
      other: string;
    };
    note: string;
    record: string;
    recording: string;
    recorded: (amount: string, n: number) => string;
    payProblem: {
      bad_amount: string;
      overpaid: (owed: string) => string;
      not_issued: string;
      void: string;
      // As the email's two.
      id_conflict: string;
      failed: string;
    };
  };
  today: {
    title: string;
    // Under Clock in, when the jobsite was chosen because the phone stands in it.
    atPlace: (job: string) => string;
    jobs: string;
    noJobs: string;
    // The arrow at the end of the chosen job's row, as a screen reader says it.
    aboutJob: (job: string) => string;
    // Nothing has been pulled on this phone yet, and why (sync/today.ts, nothingLoaded):
    // the server not reached, reached and failing, an update needed, sending paused by the
    // office's system, the session refused.
    nothingLoaded: {
      offline: string;
      failed: string;
      update: string;
      paused: string;
      signIn: string;
    };
    off: string;
    clockIn: string;
    clockInAt: (job: string) => string;
    pickToClockIn: string;
    clockOut: string;
    pause: string;
    resume: string;
    switchTo: (job: string) => string;
    hoursToday: (hours: string) => string;
    // The running timer as a screen reader says it.
    timerSpoken: (hours: number, minutes: number) => string;
    // Under the weekly schedule.
    shiftLater: (job: string, start: string) => string;
    noMoreShifts: string;
    noShift: string;
    // Over tomorrow's shift, on a day with none left.
    tomorrow: (day: string) => string;
    // The clock's card: one card, one button.
    shiftHours: (start: string, end: string) => string;
    onTheClock: string;
    onBreak: string;
    // Beside the timer on a break.
    beforeBreak: string;
    since: (time: string) => string;
    switchJob: string;
    switchTitle: string;
    // Under it: there is no second question.
    switchNow: string;
    // Clock out asks once, in a sheet that names the job, the time worked and a running
    // break: its start, with the day when that is not today.
    clockOutTitle: string;
    clockOutBody: (hours: string, job: string) => string;
    clockOutBreak: (time: string, day: string | null) => string;
    keepWorking: string;
    // A session still open from an earlier day, and what to do, said over it and in the
    // clock-out sheet.
    earlier: (job: string, day: string) => string;
    askToCorrect: string;
    clockOutNow: string;
    // The office's button, where there is no shift and by a session left open: a WhatsApp chat
    // with the office's number, and what a screen reader says of it.
    whatsAppSpoken: string;
    // Said by a screen reader when a tap has been saved; the mark itself is a check.
    captured: string;
    // A tap the phone's own store would not write: nothing was saved.
    notSaved: string;
    // The job, opened from its card.
    job: {
      address: string;
      noAddress: string;
      openMaps: string;
      notes: string;
      noNotes: string;
    };
  };
  entry: {
    types: { started: string; paused: string; resumed: string; ended: string };
    // When one saved on this phone goes out.
    unsent: string;
    // Why, and what to do on the phone, for every code a phone's own entry can get (a test
    // holds it). What to ask of the office comes after it, below.
    refusals: {
      not_scheduled: string;
      // By what was tapped: that is what to do again. `since`: the clock has moved on, and
      // there is no such tap to make.
      time_in_future: {
        started: string;
        paused: string;
        resumed: string;
        ended: string;
        since: string;
      };
      session_already_open: string;
      no_open_session: string;
      already_paused: string;
      not_paused: string;
      // What the office wrote for the day comes after it: often the day's end.
      breaks_following_event: string;
      job_id_mismatch: string;
      id_conflict: string;
      not_permitted: string;
      invalid_record: string;
      // After what to ask, below.
      other: (code: string) => string;
    };
    // What to ask of the office after a refusal: to add hours it does not have, or to check
    // those it has. On WhatsApp, whose button under the words is the logo alone, or where the
    // office has set no number to write to.
    askAdd: string;
    askAddNoChat: string;
    askCheck: string;
    askCheckNoChat: string;
  };
  sync: {
    upToDate: string;
    unsent: (count: number) => string;
    // With no connection, and what follows it while an entry waits here.
    offline: string;
    keptHere: string;
    working: string;
    paused: string;
    readOnly: string;
    updateRequired: string;
    signInAgain: string;
    // The button under it, and why it is greyed on a phone with no connection.
    signIn: string;
    signInNeeds: string;
    wrongClock: string;
    now: string;
    check: string;
    checking: string;
    // The chip under a screen's title: where this phone's entries stand, in a word;
    // `refused` where the server took one for wrong, `attention` for the rest a person acts on.
    chip: {
      sent: string;
      saved: string;
      sending: string;
      refused: string;
      attention: string;
    };
    // Said at once when a cycle hears entries refused; the chip turns to Not accepted.
    refusedNews: (count: number) => string;
    // The sheet the chip opens.
    waitingTitle: string;
    nothingWaiting: string;
  };
  // The screen over the tabs while the server asks for a newer build (ui/update-required.tsx).
  update: {
    title: string;
    worker: string;
    admin: string;
    waiting: (count: number) => string;
    get: string;
    keep: string;
  };
  week: {
    title: string;
    // The band's line: today's shift until it is over, then the next one, or that none is
    // ahead.
    todayShift: (start: string, end: string) => string;
    next: (day: string, time: string, job: string) => string;
    noNext: string;
    // How old an answer is, here and on an admin's pages (ui/age-line.tsx): the age itself
    // is held to one line.
    updated: (age: string) => string;
    never: string;
    // An old schedule: a connection checks it or, where the server refused the sign-in,
    // signing in again.
    stale: string;
    staleSignIn: string;
    // Each list's heading names its span, once; in few words on a small phone.
    shifts: string;
    shiftsShort: string;
    // In the list's place where no shift is ahead, which the band's line says: whom to write
    // to or, where the office has set no number, whom to ask.
    empty: string;
    emptyNoChat: string;
    today: string;
    hours: string;
    hoursShort: string;
    // In a week's total's place, where the two weeks begin in its middle.
    partOfWeek: string;
    noHours: string;
    open: string;
    unscheduled: string;
    // Why the office may look at an entry, in words, each led by the office's own name for
    // the flag (apps/web/src/app/i18n, reasonTags), so both sides say the same word. All but
    // `offline`: the office's tag says the entry was sent later, and this one why.
    // `unscheduled` is above.
    flags: {
      offline: string;
      corrected: string;
      user_timed: string;
      location: string;
      clock_skewed: string;
    };
  };
  // Shift reminders: the phone's own notifications (reminders.tsx).
  reminders: {
    // In Me, when the phone has refused notifications.
    refused: string;
    // Android's name for the kind of notification, in the system's settings.
    channel: string;
    startTitle: (job: string) => string;
    startBody: (time: string) => string;
    endTitle: (job: string) => string;
    endBody: (time: string) => string;
    // An entry that has waited on the phone for 30 minutes: the clock-out, or the hours. It
    // goes only once the app is open.
    unsentClockOut: string;
    unsentHours: string;
    unsentBody: string;
  };
  // Before the phone first asks for location (app/location-page.tsx): fixed words that only
  // the owner changes, as he does `arrival.body`; test/i18n.test.ts exempts them from its word
  // rules. A paragraph ends at an empty line in both.
  locationPage: {
    title: string;
    body: string;
    continue: string;
    // Me's row back to the page, for a worker who closed it before the phone was asked.
    meHelp: string;
    meOpen: string;
  };
  // The clock by notification (sync/arrival.ts, arrival.tsx): page 2, before "Always", in
  // fixed words that only the owner changes, with what the phone will ask for; Me's line;
  // the notifications; the Face ID or fingerprint prompt; and Today's one line when a tap
  // recorded nothing.
  arrival: {
    title: string;
    body: string;
    continue: string;
    // Android 11 and later open the system's settings for "Allow all the time".
    toSettings: string;
    // What the phone will ask for; after a refusal, what it allows, each with where it stands.
    asks: {
      heading: string;
      notifications: string;
      whileUsing: string;
      always: string;
      allows: string;
      allowed: string;
      notAllowed: string;
    };
    // Me, in fixed words that only the owner changes: on, turned on by the office and not
    // set up on this phone yet, and off.
    me: {
      on: string;
      setUp: string;
      setUpAction: string;
      off: string;
    };
    // Why it cannot be set up yet: the key off (its name as Me says it), a build made
    // without it, an Android phone whose face unlock is too weak to confirm.
    needsKey: (name: string) => string;
    buildOff: string;
    weakOff: string;
    // Stopped on the way to on: what was refused, and the way to the phone's settings.
    refused: string;
    openSettings: string;
    channel: string;
    inTitle: (job: string) => string;
    inBody: string;
    outTitle: (job: string) => string;
    outBody: string;
    // The shift's end, for a person it is on for: the same offer.
    endBody: (time: string) => string;
    promptIn: (job: string) => string;
    promptOut: (job: string) => string;
    // The prompt's Cancel, in the app's language.
    cancel: string;
    nothing: {
      off: string;
      used: string;
      started: string;
      gone: string;
      closed: string;
      onClock: string;
      offClock: string;
      unconfirmed: string;
      error: string;
    };
  };
  // The Crew tab: admins only, online only.
  crew: {
    title: string;
    offline: string;
    empty: string;
    byPerson: string;
    byJob: string;
    status: {
      working: string;
      break: string;
      late: string;
      expected: string;
      done: string;
    };
    // In a person's row, where a shift's hours stand: since when they are on the clock.
    since: (time: string) => string;
    // Beside On a break: the time a person clocked in, not the break's start.
    clockSince: (time: string) => string;
    noShift: string;
    earlierTitle: string;
    earlierRow: (job: string, day: string) => string;
    // On Crew, on Schedule's today and in a person's sheet, and over the form it opens.
    addToday: string;
    person: {
      shifts: string;
      noShifts: string;
      at: (job: string) => string;
      // Over WhatsApp's button, and what a screen reader says of it, which names the person.
      whatsApp: string;
      whatsAppSpoken: (name: string) => string;
      noPhone: string;
      move: string;
    };
    form: {
      who: string;
      job: string;
      noJobs: string;
      // Moving a person, where the job they are on is the only one open.
      noOtherJob: string;
      // Over a shift's start and end; and at the end of a choice made, what opens its list.
      hours: string;
      change: string;
      start: string;
      end: string;
      earlier: (what: string) => string;
      later: (what: string) => string;
      addSave: string;
      added: string;
      moveTitle: (name: string) => string;
      moveFrom: (time: string) => string;
      moveEndKept: (time: string) => string;
      moveTell: string;
      moveSave: string;
      moved: string;
      // Over the button: what is still to be chosen. The last two also at their own list.
      pickBoth: string;
      pickPerson: string;
      pickJob: string;
      // Between who and the job: what the person's latest shift has filled in, both or the
      // one that was left to it (admin/schedule.ts, filledIn).
      lastFilled: string;
      lastJob: string;
      lastHours: string;
      // The people could not be read: nobody to choose.
      noPeople: string;
    };
    // Keyed by the server's codes (sync/crew.ts, Refusal); `clocked` is Schedule's.
    refusal: {
      schedule: string;
      user_inactive: string;
      user_admin: string;
      job_archived: string;
      same_job: string;
      started: string;
      clocked: string;
      locked: string;
      stale: string;
      changed: string;
      gone: string;
      not_earlier: string;
      failed: string;
      // No answer came: it may have been made.
      unknown: string;
      // The server refuses the sign-in: today.nothingLoaded.signIn.
      sign_in: string;
    };
    job: {
      here: string;
      nobodyHere: string;
      scheduled: string;
      located: string;
      notLocated: string;
      setLocation: string;
      confirmTitle: string;
      // `metres`: the radius a jobsite gets when it is set from the phone.
      confirmBody: (job: string, metres: number) => string;
      confirm: string;
      locating: string;
      noFix: string;
      set: string;
    };
  };
  age: {
    justNow: string;
    minutes: (n: number) => string;
    hours: (n: number) => string;
    days: (n: number) => string;
  };
  // Me, for a person whose login has no email: add one, proved by a code mailed to it
  // (ui/add-email.tsx, a sheet from its row). `refused` is keyed by the server's own codes
  // (me/add-email.ts).
  addEmail: {
    title: string;
    help: string;
    email: string;
    invalid: string;
    send: string;
    sending: string;
    codeTitle: (email: string) => string;
    codeHelp: string;
    code: string;
    add: string;
    adding: string;
    again: string;
    other: string;
    added: string;
    refused: {
      company_closed: string;
      has_email: string;
      email_taken: string;
      too_soon: string;
      not_sent: string;
      no_code: string;
      expired: string;
      wrong_code: string;
      too_many: string;
      address_held: string;
      // No answer came: the code may have been sent, or the email added.
      failed: string;
    };
  };
  // An admin's Today: what needs attention, as the office's Today says it (no clock-in).
  adminToday: {
    attention: string;
    attentionClear: string;
    stillOpen: (name: string, job: string, day: string) => string;
    fixInOffice: string;
    noNumber: string;
    onTheClock: string;
    nobodyWorking: string;
    expected: string;
    nobodyExpected: string;
    money: string;
    owed: (amount: string, invoices: number) => string;
    nothingOwed: string;
    overdue: (amount: string) => string;
    drafts: (n: number) => string;
    notInvoiced: (n: number) => string;
    offline: string;
  };
  // What stands in for a screen that could not be shown (ui/fallback.tsx).
  fallback: {
    notFoundCode: string;
    notFoundTitle: string;
    notFoundBody: string;
    errorCode: string;
    errorTitle: string;
    errorBody: string;
    goToToday: string;
    reference: string;
  };
  me: {
    title: string;
    language: string;
    english: string;
    spanish: string;
    signOut: string;
    unsentKept: (count: number) => string;
    // An admin's own name, theirs to write.
    name: string;
    // How the person signs in, in one card: the number, the email and the phone's own lock.
    signInHow: string;
    number: string;
    email: string;
    // Under a worker's card, of the name in the band too. The second, for a person with no
    // email.
    byOffice: string;
    byOfficeNumber: string;
    signInBySupport: string;
    // The server has not answered with the person's details yet.
    notLoaded: string;
    save: string;
    saved: string;
    // No answer came: it may have been saved.
    saveFailed: string;
    build: (build: string) => string;
    // A staging build only: the answer to a long press on the build's number.
    testReportSent: string;
  };
};

export const LANGUAGES = ["en", "es"] as const;
export type Language = (typeof LANGUAGES)[number];
