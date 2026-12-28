import { EARLY_MINUTES } from "@trader/api/contract";
import type { Catalog } from "./catalog";

// A time held to one line: "5:00 PM" never parts from its "PM".
const NBSP = String.fromCharCode(0xa0);
const nb = (time: string) => String(time).replace(/ /g, NBSP);

export const en: Catalog = {
  appName: "TRADER",
  loading: "Loading…",
  saving: "Saving…",
  retry: "Try again",
  sheet: {
    close: "Close",
    ask: "What you changed here is not saved. Discard it?",
    keep: "Keep editing",
    discard: "Discard",
    kept: "What you chose stays here.",
  },
  signIn: {
    title: "Team sign-in",
    google: "Continue with Google",
    apple: "Continue with Apple",
    or: "or",
    keySignIn: (name) => `Sign in with ${name}`,
    helper: "We will send you a code.",
    address: "Mobile number or email",
    send: "Send me a code",
    sending: "Sending…",
    badAddress: "Enter a ten-digit mobile number or an email address.",
    codeTitle: "Enter the code",
    codeTexted: (number) => `We texted it to ${number}.`,
    codeEmailed: "We emailed it to",
    code: "Code",
    digits: (count) => `${count} digits`,
    checking: "Checking…",
    submit: "Sign in",
    resend: "Send another code",
    resendIn: (seconds) => `Send another code in ${seconds} s`,
    change: "Use a different number or email",
    lastNumber: "Last time on this phone you signed in with this number.",
    lastEmail: "Last time on this phone you signed in with this email.",
    sendToNumber: (number) => `Send a code to ${number}`,
    sendToEmail: (email) => `Send a code to\n${email}`,
    codeResent: "We sent a new code.",
    notAdded: "No company has added this sign-in. Ask the office.",
    notAddedApple:
      "Apple did not share an email the office has. If you used Hide My Email, open Settings, tap your name, then Sign in with Apple, TRADER and Delete. Then try again and share your email. Or sign in with your number or email.",
    keyGone: (name) =>
      `You can no longer sign in with ${name} on this phone. Use a code instead.`,
    codeWrong: "That code did not work. Check it, or ask for a new one.",
    codeExpired: "That code has expired. Ask for a new one.",
    tooMany: "Too many tries. Wait a few minutes, then try again.",
    locked: "This sign-in is locked for now. Try again later, or ask the office.",
    failed: "That did not go through. Check your connection and try again.",
    trouble: "Trouble signing in?",
    troubleNoCode:
      "No code yet? Wait 30 seconds, then ask for a new one. You can also use your email if the office has it.",
    troubleNewPhone: "New phone? Sign in with a code, as the first time.",
    troubleNeverInvited: "Never invited? Only the office can add you. Ask them.",
    demo: "I have a demo code",
    demoHelp: "For the demo company only. No text message is sent.",
    demoPhone: "Demo mobile number",
    demoCode: "Demo code",
    demoSubmit: "Sign in to the demo",
    badDemo: "That number and code are not a demo account's.",
    back: "Back",
    unavailable: "Sign-in is not part of this build yet.",
    developmentOnly:
      "Development sign-in: no code is sent, and 123456 is the code. It is not in a release build.",
  },
  biometric: {
    names: { faceId: "Face ID", touchId: "Touch ID", fingerprint: "fingerprint" },
    offerTitle: "Sign in faster",
    offerBody: (name) =>
      `Next time, sign in with ${name} instead of a code. Your phone's passcode works too.`,
    prompt: "Sign in to TRADER",
    turnOn: (name) => `Turn on ${name}`,
    notNow: "Not now",
    failed: "That did not go through. You can turn it on later in Me.",
    meLabel: (name) => `Sign in with ${name}`,
    meOn: "On. Only on this phone. Signing out keeps it.",
    meOff: "Off. Only on this phone. Signing out keeps it.",
  },
  tabs: {
    today: "Today",
    week: "Week",
    schedule: "Schedule",
    invoices: "Invoices",
    crew: "Crew",
    me: "Me",
  },
  kept: {
    needsConnection: "A change needs a connection.",
    asOf: (time) =>
      `This is how it stood at ${nb(time)}. It reads again when this phone reaches the office.`,
    asOfDay: (day, time) =>
      `This is how it stood on ${day} at ${nb(time)}. It reads again when this phone reaches the office.`,
    refusedAsOf: (time) =>
      `The office's system did not accept this sign-in. This is how it stood at ${nb(time)}.`,
    refusedAsOfDay: (day, time) =>
      `The office's system did not accept this sign-in. This is how it stood on ${day} at ${nb(time)}.`,
  },
  schedule: {
    title: "Schedule",
    offline:
      "Schedule needs a connection. Nothing is shown until this phone reaches the office.",
    previousWeek: "Previous week",
    nextWeek: "Next week",
    daySpoken: (day, shifts) =>
      `${day}, ${shifts === 1 ? "1 shift" : `${shifts} shifts`}`,
    todaySpoken: (day, shifts) =>
      `Today, ${day}, ${shifts === 1 ? "1 shift" : `${shifts} shifts`}`,
    today: "Today",
    empty: (day) => `Nobody has a shift on ${day}. Add one with the button below.`,
    add: "Add a shift",
    addOn: (day) => `Add a shift on ${day}`,
    started: "Started",
    deactivated: "Deactivated",
    shiftOf: (name) => `${name}'s shift`,
    day: "Day",
    save: "Save the shift",
    remove: "Remove the shift",
    lockedExplain:
      "Someone has clocked in on this shift, so its job, day and start are fixed. It can end early. Recorded hours do not change: they clock out on their own phone.",
    endEarlyAt: "Ends at",
    endEarly: "End early",
    endedEarly: "The shift now ends earlier.",
    notAfterStart: "Choose a time after the shift's start.",
    unchanged: "Nothing changed.",
    did: {
      added: (name, day) => `Shift added for ${name} on ${day}.`,
      moved: (name, day) => `${name}'s shift moved to ${day}.`,
      changed: (name, hours) => `${name}'s shift changed to ${hours}.`,
      removed: (name, day) => `${name}'s shift on ${day} removed.`,
    },
    undo: "Undo",
    undoing: "Undoing…",
    undoneChange: "Undone: the shift is as it was.",
    undoneAdd: "Undone: nothing was added.",
    notUndone: (why) => `It could not be undone. ${why}`,
    notSaved: (why) => `Nothing was saved. ${why}`,
    changedTo: (value) => `Changed on another screen to: ${value}`,
  },
  invoices: {
    title: "Invoices",
    outstanding: "owed",
    overdue: (amount) => `${amount} overdue`,
    nothingOwed: "Nothing owed.",
    offline:
      "Invoices need a connection. Nothing is shown until this phone reaches the office.",
    empty:
      "No invoices yet. They are drafted and issued in the office, and show here once they are.",
    truncated: (shown) =>
      `Showing the newest ${shown}. The office has the rest, on each job's page.`,
    number: (n) => `Invoice ${n}`,
    status: {
      draft: "Draft",
      issued: "Issued",
      partly_paid: "Partly paid",
      paid: "Paid",
      overdue: "Overdue",
      void: "Void",
    },
    notSent: "Not sent",
    owes: (amount) => `${amount} owed`,
    comesTo: (amount) => `Comes to ${amount}`,
    rowSpoken: (title, customer, status, figure) =>
      `${title}, ${customer}, ${status}, ${figure}`,
    back: "Invoices",
    invoiceOffline:
      "This invoice needs a connection. Nothing is shown until this phone reaches the office.",
    draftHere: "A draft is written and issued in the office. Here it can only be read.",
    voidHere: "This invoice is void. It keeps its number and is not sent again.",
    customer: "Customer",
    job: "Job",
    issuedOn: (day) => `Issued ${day}`,
    dueOn: (day) => `Due ${day}`,
    lines: "Lines",
    lineOf: (quantity, price) => `${quantity} × ${price}`,
    subtotal: "Subtotal",
    tax: "Tax",
    total: "Total",
    owed: (amount) => `${amount} owed`,
    paidInFull: "Paid in full",
    payments: "Payments",
    noPayments: "No payment recorded yet.",
    paymentLine: (amount, day, method) => `${amount} · ${day} · ${method}`,
    reversal: "Reversal",
    reversed: "Reversed",
    sends: "Emails",
    noSends: "Not sent yet.",
    neverSent: "It was never sent.",
    sentTo: (to, day, time) => `Sent to ${to} on ${day} at ${time}.`,
    failedTo: (to, day, time) => `Failed: not sent to ${to} on ${day} at ${time}.`,
    pdf: "PDF",
    pdfOpening: "Opening the PDF…",
    pdfFailed: "The PDF could not be opened. Try again, or download it in the office.",
    email: "Email to customer",
    emailOf: (n) => `Email invoice ${n}`,
    emailExplain:
      "Sends this invoice as a PDF. Each send is kept here, whether it went or not.",
    sendTo: "Send to",
    send: "Send invoice",
    sending: "Sending…",
    sent: (to) => `Sent to ${to}.`,
    badAddress: "Enter an email address, like name@example.com.",
    sendProblem: {
      mail_not_configured: "Email is not set up for this office yet. Nothing was sent.",
      recipient_not_allowed:
        "This system may not send to that address. Nothing was sent.",
      provider_refused:
        "The mail service refused the message. Check the address and send again.",
      provider_unreachable:
        "The mail service could not be reached. Send it again in a moment.",
      not_issued:
        "This invoice is a draft, so there is nothing to send. Issue it in the office.",
      void: "This invoice is void, so it is not sent.",
      id_conflict:
        "The earlier email may have gone out. Check Emails on the invoice before sending it again.",
      not_sent: "That did not go through. Send it again.",
      failed:
        "No answer came back. Check this phone's connection and try again: the same email is never sent twice.",
    },
    pay: "Record a payment",
    payOf: (n) => `Record a payment on invoice ${n}`,
    payExplain:
      "A note of money the customer paid. TRADER takes no payment and moves no money.",
    amount: "Amount",
    paidOn: "Paid on",
    earlierDay: "A day earlier",
    laterDay: "A day later",
    method: "Method",
    lastMethod: (method) => `Their last payment was by ${method}, so it is chosen.`,
    methods: {
      check: "Check",
      cash: "Cash",
      card: "Card",
      bank_transfer: "Bank transfer",
      other: "Other",
    },
    note: "Note (optional)",
    record: "Record payment",
    recording: "Recording…",
    recorded: (amount, n) => `Payment of ${amount} recorded on invoice ${n}.`,
    payProblem: {
      bad_amount: "Enter the amount paid, above zero.",
      overpaid: (owed) => `That is more than the ${owed} still owed.`,
      not_issued: "This invoice is a draft, so no payment can be recorded on it yet.",
      void: "This invoice is void, so no payment is recorded on it.",
      id_conflict:
        "The earlier payment may have gone through. Check Payments before recording it again.",
      failed:
        "No answer came back. Check this phone's connection and try again: the same payment is never recorded twice.",
    },
    cancel: "Cancel",
  },
  today: {
    title: "Today",
    atPlace: (job) => `You are at ${job}, so it is chosen. Choose another to change it.`,
    jobs: "Your jobs",
    noJobs: "No job is open yet.",
    aboutJob: (job) => `Address and notes of ${job}`,
    nothingLoaded: {
      offline: "This phone has not loaded your jobs yet. Connect and try again.",
      failed:
        "This phone has not loaded your jobs yet. That did not go through. Try again.",
      update: "Update the app to load your jobs.",
      paused: "The office's system has paused this app for now. Try again later.",
      signIn: "The office's system did not accept this sign-in. Sign in again.",
    },
    off: "You are off the clock.",
    working: (job, since) => `On the clock at ${job} since ${since}.`,
    paused: (job) => `On a break at ${job}.`,
    clockIn: "Clock in",
    clockInAt: (job) => `Clock in at ${job}`,
    pickToClockIn: "Choose a job above to clock in.",
    clockOut: "Clock out",
    pause: "Start break",
    resume: "End break",
    switchTo: (job) => `Switch to ${job}`,
    hoursToday: (hours) => `${hours} worked today`,
    timerSpoken: (hours, minutes) =>
      `${hours} ${hours === 1 ? "hour" : "hours"}, ${minutes} ${minutes === 1 ? "minute" : "minutes"}`,
    shiftNow: (job, start, end) => `Your shift: ${job}, ${start}–${end}.`,
    shiftLater: (job, start) =>
      `Your next shift is at ${job} at ${start}. You can clock in ${EARLY_MINUTES} minutes before.`,
    noMoreShifts: "You have no more shifts today.",
    noShift: "You have no shift today.",
    tomorrow: (day) => `Tomorrow · ${day}`,
    attention: "Needs attention",
    // One piece that breaks only between its two times, after the dash.
    shiftHours: (start, end) => `${nb(start)}${NBSP}– ${nb(end)}`,
    onTheClock: "On the clock",
    onBreak: "On a break",
    beforeBreak: "worked before the break",
    since: (time) => `Since ${time}`,
    switchJob: "Switch job",
    switchTitle: "Switch to which job?",
    switchNow: "You switch as soon as you press a job.",
    clockOutTitle: "Clock out?",
    clockOutBody: (hours, job) => `${hours} worked at ${job}.`,
    clockOutBreak: (time, day) =>
      `You have been on a break since ${day === null ? "" : `${day} at `}${time}. That time is not counted.`,
    keepWorking: "Keep working",
    earlier: (job, day) => `You are still on the clock at ${job} from ${day}.`,
    askToCorrect: "Clock out now, then ask the office to correct the time.",
    clockOutNow: "Clock out now",
    whatsAppSpoken: "Message the office on WhatsApp",
    captured: "Saved on this phone",
    notSaved: "Not saved. Try again.",
    job: {
      address: "Address",
      noAddress: "The office has not added an address.",
      openMaps: "Open in maps",
      notes: "Notes from the office",
      noNotes: "No notes for this job.",
    },
  },
  entry: {
    types: {
      started: "Clock in",
      paused: "Break started",
      resumed: "Break ended",
      ended: "Clock out",
    },
    unsent: "It will be sent when TRADER is open and there is a connection.",
    refusals: {
      not_scheduled:
        "You had no shift on that job then. Message the office on WhatsApp to add your hours.",
      time_in_future: {
        started:
          "This phone's clock was ahead. Set the time automatically, then clock in again. Message the office on WhatsApp to check your hours.",
        paused:
          "This phone's clock was ahead. Set the time automatically, then start the break again. Message the office on WhatsApp to check your hours.",
        resumed:
          "This phone's clock was ahead. Set the time automatically, then end the break again. Message the office on WhatsApp to check your hours.",
        ended:
          "This phone's clock was ahead. Set the time automatically, then clock out again. Message the office on WhatsApp to check your hours.",
        since:
          "This phone's clock was ahead. Set the time automatically. Message the office on WhatsApp to check your hours.",
      },
      session_already_open:
        "You were already on the clock. Message the office on WhatsApp to check your hours.",
      no_open_session:
        "You were not on the clock then. Message the office on WhatsApp to check your hours.",
      already_paused:
        "You were already on a break. Message the office on WhatsApp to check your hours.",
      not_paused:
        "You were not on a break then. Message the office on WhatsApp to check your hours.",
      breaks_following_event:
        "The office already had a later entry. Message the office on WhatsApp to check your hours.",
      job_id_mismatch:
        "You were on the clock at another job then. Message the office on WhatsApp to check your hours.",
      id_conflict:
        "The office already had another entry in its place. Message the office on WhatsApp to check your hours.",
      not_permitted:
        "That job is closed. Message the office on WhatsApp to add your hours.",
      invalid_record:
        "It could not be read. Message the office on WhatsApp to add your hours.",
      other: (code) =>
        `Message the office on WhatsApp to add your hours. Tell them: ${code}.`,
    },
  },
  sync: {
    upToDate: "Everything is sent.",
    unsent: (count) =>
      count === 1 ? "1 entry not sent yet." : `${count} entries not sent yet.`,
    offline: "No connection.",
    keptHere: "Your entries are saved on this phone.",
    working: "Sending…",
    paused:
      "Sending is paused by the office's system. Your entries are saved on this phone. Open TRADER again later to send them.",
    readOnly: "Sending is paused for now. Your entries are saved on this phone.",
    updateRequired: "Update the app to send your entries. They are saved on this phone.",
    signInAgain: "Sign in again to send your entries. They are saved on this phone.",
    signIn: "Sign in again",
    signInNeeds: "Signing in needs a connection.",
    wrongClock:
      "This phone's clock looks wrong. Set the time automatically in the phone's settings.",
    now: "Send now",
    check: "Check now",
    checking: "Checking…",
    chip: {
      sent: "Sent",
      saved: "Saved on phone",
      sending: "Sending",
      refused: "Not accepted",
      attention: "Needs attention",
    },
    refusedNews: (count) =>
      count === 1
        ? "The office's system did not accept an entry. Tap Not accepted to see why."
        : `The office's system did not accept ${count} entries. Tap Not accepted to see why.`,
    waitingTitle: "Your entries",
    nothingWaiting: "Nothing is waiting on this phone.",
  },
  update: {
    title: "Update TRADER",
    worker:
      "This version can no longer send your entries. The clock still works: they are saved on this phone and go out once you update.",
    admin: "This version can no longer reach the office. Update it to carry on.",
    waiting: (count) =>
      count === 1
        ? "1 entry waiting on this phone."
        : `${count} entries waiting on this phone.`,
    get: "Get the update",
    keep: "Keep clocking on this phone",
  },
  week: {
    title: "Week",
    todayShift: (start, end) => `Today, ${nb(start)}${NBSP}– ${nb(end)}`,
    next: (day, time, job) => `Next: ${day}, ${time}, ${job}`,
    noNext: "No shift ahead.",
    updated: (age) => `Updated ${nb(age)}.`,
    never: "Not loaded on this phone yet.",
    stale: "This may be out of date. Connect to check it.",
    staleSignIn: "This may be out of date. Sign in again to check it.",
    shifts: "Your shifts, the next two weeks",
    shiftsShort: "Your shifts, next 2 weeks",
    empty: "You have no shifts. Message the office on WhatsApp.",
    emptyNoChat: "You have no shifts. Ask the office.",
    today: "Today",
    hours: "Your hours, the last two weeks",
    hoursShort: "Your hours, last 2 weeks",
    partOfWeek: "Part of a week",
    noHours: "No hours to show.",
    open: "On the clock",
    unscheduled: "Not on the schedule: the office may check it.",
    flags: {
      offline: "Offline: saved on the phone and sent later.",
      corrected: "Corrected: the office corrected this.",
      user_timed: "Entered by hand: the time was typed, not clocked.",
      location: "Location: none, or away from the jobsite.",
      clock_skewed: "Phone clock off: this phone's clock looked wrong.",
    },
  },
  reminders: {
    refused:
      "This phone is not letting TRADER send notifications. Allow them in the phone's settings.",
    channel: "Shift reminders",
    startTitle: (job) => `Your shift at ${job} starts soon`,
    startBody: (time) => `It starts at ${time}. Clock in when you are there.`,
    endTitle: (job) => `Your shift at ${job} has ended`,
    endBody: (time) => `It ended at ${time} and you are still on the clock.`,
    unsentClockOut: "Your clock-out has not been sent",
    unsentHours: "Your hours have not been sent",
    unsentBody: "Open TRADER where there is signal.",
  },
  locationPage: {
    title: "Location at the clock",
    body: "When you tap to clock in or out, switch jobsite, or start or end a break, TRADER records where the phone is at that moment: one position.\n\nYour office sees whether the tap was at the jobsite. It does not see a map, and the app does not follow you between taps.\n\nYou can refuse: the clock still works, and your entries are marked as having no location.",
    continue: "Continue",
    meHelp:
      "You closed this page, so your entries carry no location. You can open it again.",
    meOpen: "Open",
  },
  arrival: {
    title: "The clock by notification",
    body: "TRADER collects location data to offer you clock in and clock out when you arrive at or leave a scheduled jobsite, even when the app is closed or not in use.\n\nYour phone does the watching, for the jobsites of your shifts of today and tomorrow. Arriving and leaving are not recorded, and nothing is sent to your office until you tap the notification and confirm with Face ID or your fingerprint.\n\nOn the next screen choose Always (iPhone) or Allow all the time (Android).\n\nYour office turns this on and off for you. You can stop it at any time in the phone's settings.",
    continue: "Continue",
    toSettings: "Continue to settings",
    asks: {
      heading: "The phone will ask for:",
      notifications: "Notifications",
      whileUsing: "Location while you use the app",
      always: "Location always, for your jobsites",
      allows: "What the phone allows:",
      allowed: "Allowed",
      notAllowed: "Not allowed",
    },
    me: {
      on: "The clock by notification is on. Your office turns it on and off.",
      setUp: "Your office turned on the clock by notification. Set it up on this phone.",
      setUpAction: "Set it up",
      off: "The clock by notification is off. Your office turns it on.",
    },
    needsKey: (name) => `Turn on ${name} sign-in first.`,
    buildOff: "This version of TRADER does not have it yet.",
    weakOff:
      "This phone's face unlock is not strong enough to confirm the clock. Use a fingerprint.",
    refused:
      "It stays off: the phone did not allow what it needs. Allow it in the phone's settings.",
    openSettings: "Open the phone's settings",
    channel: "Clock by notification",
    inTitle: (job) => `You are at ${job}`,
    inBody: "Tap to clock in.",
    outTitle: (job) => `You left ${job}`,
    outBody: "Tap to clock out.",
    endBody: (time) => `It ended at ${time}. Tap to clock out.`,
    promptIn: (job) => `Clock in at ${job}`,
    promptOut: (job) => `Clock out of ${job}`,
    cancel: "Cancel",
    nothing: {
      off: "Nothing was recorded: the clock by notification is off.",
      used: "Nothing was recorded: that notification was already used.",
      started: "Nothing was recorded: you already clocked in on that shift.",
      gone: "Nothing was recorded: that shift is no longer on your schedule.",
      closed: "Nothing was recorded: that shift is not open for clocking in now.",
      onClock: "Nothing was recorded: you are already on the clock.",
      offClock: "Nothing was recorded: you are not on the clock at that job.",
      unconfirmed: "Nothing was recorded: it was not confirmed.",
      error: "Nothing was recorded: something went wrong on the phone.",
    },
  },
  crew: {
    title: "Crew",
    offline:
      "Crew needs a connection. Nothing is shown until this phone reaches the office.",
    empty: "Nobody has a shift or has clocked in today.",
    byPerson: "By person",
    byJob: "By job",
    status: {
      working: "On the clock",
      break: "On a break",
      late: "Late",
      expected: "Expected",
      done: "Done",
    },
    clockSince: (time) => `On the clock since ${time}`,
    noShift: "No shift today",
    earlierTitle: "Still on the clock from an earlier day",
    earlierRow: (job, day) => `At ${job} since ${day}.`,
    addAny: "Add a shift today",
    person: {
      shifts: "Today's shifts",
      noShifts: "No shift today.",
      at: (job) => `At ${job}`,
      whatsAppSpoken: (name) => `Message ${name} on WhatsApp`,
      noPhone: "No phone number for this person.",
      add: "Add a shift today",
      move: "Move to another job",
    },
    form: {
      who: "Who",
      job: "Job",
      noJobs: "No job is open.",
      start: "Starts",
      end: "Ends",
      earlier: (what) => `${what}: 15 minutes earlier`,
      later: (what) => `${what}: 15 minutes later`,
      addTitle: "Add a shift today",
      addSave: "Add the shift",
      added: "Shift added.",
      moveTitle: (name) => `Move ${name}`,
      moveFrom: (time) => `From ${time} they are on the job you choose.`,
      moveEndKept: (time) => `Until ${time}, when the shift they are on ends.`,
      moveTell: "Tell them: they switch job on their own phone.",
      moveSave: "Move them",
      moved: "Moved.",
      cancel: "Cancel",
      pickPerson: "Choose a person.",
      pickJob: "Choose a job.",
      lastFilled: "Their last job and hours are filled in. Change what differs.",
      noPeople: "The crew could not be read. Check your connection and try again.",
    },
    refusal: {
      schedule: "They already have a shift at that time.",
      user_inactive: "This person is deactivated.",
      user_admin: "This person is an admin. An admin has no shifts.",
      job_archived: "This job is archived.",
      same_job: "They are already on that job.",
      started: "They clocked in on that shift after the time you chose.",
      clocked:
        "Someone has already clocked in that day, and this would change what allowed it.",
      locked:
        "Someone has clocked in on this shift, so it cannot change. Correct its hours in the office's Hours.",
      stale: "This shift changed meanwhile. Close this and try again.",
      changed: "This shift was changed on another screen.",
      gone: "This shift was removed on another screen.",
      not_earlier: "Choose a time before the end the shift has now.",
      failed: "That did not go through. Check your connection and try again.",
      unknown:
        "We could not tell whether that went through. Check your connection and try again: it is safe.",
      sign_in: "The office's system did not accept this sign-in. Sign in again.",
    },
    job: {
      here: "Here now",
      nobodyHere: "Nobody is on the clock here.",
      scheduled: "Also here today",
      located: "This jobsite has a location.",
      notLocated: "This jobsite has no location yet.",
      setLocation: "Set the jobsite's location here",
      confirmTitle: "Set the location here?",
      confirmBody: (job, metres) =>
        `Where you are standing becomes the location of ${job}. A clock-in more than ${metres} m away is flagged for the office.`,
      confirm: "Set it here",
      locating: "Finding where you are…",
      noFix:
        "This phone could not find where you are. Allow location for TRADER and try again outside.",
      set: "Location set.",
    },
  },
  age: {
    justNow: "just now",
    minutes: (n) => (n === 1 ? "1 minute ago" : `${n} minutes ago`),
    hours: (n) => (n === 1 ? "1 hour ago" : `${n} hours ago`),
    days: (n) => (n === 1 ? "1 day ago" : `${n} days ago`),
  },
  addEmail: {
    title: "Add an email",
    help: "Add an email to sign in with it too. We send it a code to prove it is yours.",
    email: "Email",
    invalid: "Type a full email address.",
    send: "Send me a code",
    sending: "Sending…",
    codeTitle: (email) => `Enter the code we emailed to ${email}`,
    codeHelp: "It works for 10 minutes.",
    code: "Code",
    add: "Add the email",
    adding: "Adding…",
    again: "Send another code",
    other: "Use another email",
    cancel: "Cancel",
    added: "Added. You can sign in with this email too.",
    refused: {
      company_closed: "The demo company cannot add an email.",
      has_email: "You already have an email. The office changes it.",
      email_taken:
        "Someone in your company already has this email. Use another email, or ask the office.",
      too_soon: "A code went out less than a minute ago. Wait a moment, then ask again.",
      not_sent: "The code could not be sent. Check the email and try again.",
      no_code: "Ask for a code first.",
      expired: "That code has expired. Ask for a new one.",
      wrong_code: "That code did not work. Check it, or ask for a new one.",
      too_many: "Too many tries. Try again in a day.",
      address_held: "This email signs in to another account. Use another email.",
      failed:
        "We could not tell whether that went through. Check your connection and try again: it is safe.",
    },
  },
  adminToday: {
    attention: "Needs attention",
    attentionClear: "Nothing needs attention.",
    stillOpen: (name, job, day) =>
      `${name} is still on the clock at ${job} since ${day}.`,
    fixInOffice: "Correct it in Hours, in the office.",
    late: (name, job, start) => `${name} is late for ${job}, which started at ${start}.`,
    noNumber: "No number",
    onTheClock: "On the clock now",
    nobodyWorking: "Nobody is on the clock.",
    at: (job, since) => `${job}, since ${since}`,
    onBreakAt: (job, since) => `On a break at ${job}. On the clock since ${since}.`,
    expected: "Expected",
    nobodyExpected: "Nobody is expected.",
    expectedAt: (job, start) => `${job}, from ${start}`,
    money: "Money",
    owed: (amount, invoices) =>
      `${amount} owed on ${invoices === 1 ? "1 invoice" : `${invoices} invoices`}`,
    nothingOwed: "Nothing is owed.",
    overdue: (amount) => `${amount} overdue`,
    drafts: (n) =>
      n === 0
        ? "No drafts waiting."
        : n === 1
          ? "1 draft waiting to be issued"
          : `${n} drafts waiting to be issued`,
    notInvoiced: (n) =>
      n === 0
        ? "Every complete job has an invoice."
        : n === 1
          ? "1 complete job has no invoice"
          : `${n} complete jobs have no invoice`,
    offline:
      "Today needs a connection. Nothing is shown until this phone reaches the office.",
  },
  fallback: {
    notFoundCode: "Error 404",
    notFoundTitle: "This screen is not here",
    notFoundBody:
      "The link may be old, or the screen may have moved. Nothing on this phone was changed.",
    errorCode: "Something went wrong",
    errorTitle: "This screen could not be shown",
    errorBody:
      "Nothing on this phone was lost: your hours are kept and sent as usual. Try again.",
    goToToday: "Go to Today",
    tryAgain: "Try again",
    reference: "Reference",
  },
  me: {
    title: "Me",
    language: "Language",
    english: "English",
    spanish: "Español",
    signOut: "Sign out",
    unsentKept: (count) =>
      count === 1
        ? "1 entry has not been sent. It stays on this phone and is sent when you sign in again."
        : `${count} entries have not been sent. They stay on this phone and are sent when you sign in again.`,
    name: "Your name",
    signInHow: "How you sign in",
    number: "Number",
    email: "Email",
    byOffice: "The office changes your name, number and email.",
    byOfficeNumber: "The office changes your name and number.",
    signInBySupport:
      "You sign in with this. Ask TRADER support to change it: support@jpteq.app",
    notLoaded:
      "Your details could not load: this phone could not reach the office. Connect and try again.",
    save: "Save",
    saved: "Saved.",
    saveFailed:
      "We could not tell whether that went through. Check your connection and try again: it is safe.",
    build: (build) => `Build ${build}`,
    testReportSent: "Test report sent.",
  },
};
