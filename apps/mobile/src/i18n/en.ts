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
  signIn: {
    title: "Team sign-in",
    google: "Continue with Google",
    apple: "Continue with Apple",
    or: "or",
    keySignIn: (name) => `Sign in with ${name}`,
    helper: "Enter your mobile number or email. We will send you a code.",
    address: "Mobile number or email",
    send: "Send me a code",
    sending: "Sending…",
    badAddress: "Enter a ten-digit mobile number or an email address.",
    codeTitle: "Enter the code",
    codeTexted: (number) => `We texted it to ${number}.`,
    codeEmailed: (address) => `We emailed it to ${address}.`,
    code: "Code",
    checking: "Checking…",
    submit: "Sign in",
    resend: "Send another code",
    resendIn: (seconds) => `Send another code in ${seconds} s`,
    change: "Use a different number or email",
    notAdded: "No company has added this sign-in. Ask the office.",
    notAddedApple:
      "Apple did not share an email the office has. If you used Hide My Email, open Settings, tap your name, then Sign in with Apple, TRADER and Delete. Then try again and share your email. Or sign in with your number or email.",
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
    on: "On",
    off: "Off",
    meHelp: "On this phone only. Signing out keeps it.",
  },
  tabs: { today: "Today", week: "Week", crew: "Crew", me: "Me" },
  today: {
    title: "Today",
    jobs: "Your jobs",
    noJobs: "No job is open yet. Message the office on WhatsApp.",
    nothingLoaded: {
      offline: "This phone has not loaded your jobs yet. Connect and try again.",
      failed:
        "This phone has not loaded your jobs yet. That did not go through. Try again.",
      update: "Update the app to load your jobs.",
      paused: "The office's system has paused this app for now. Try again later.",
      signIn:
        "The office's system did not accept this sign-in. Sign out in Me, then sign in again.",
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
    noShift: "You have no shift today. Message the office on WhatsApp.",
    attention: "Needs attention",
    // One piece that breaks only between its two times, after the dash.
    shiftHours: (start, end) => `${nb(start)}${NBSP}– ${nb(end)}`,
    onTheClock: "On the clock",
    onBreak: "On a break",
    since: (time) => `Since ${time}`,
    switchJob: "Switch job",
    switchTitle: "Switch to which job?",
    clockOutTitle: "Clock out?",
    clockOutBody: (hours, job) => `${hours} worked at ${job}.`,
    keepWorking: "Keep working",
    earlier: (job, day) => `You are still on the clock at ${job} from ${day}.`,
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
      close: "Close",
    },
  },
  entry: {
    types: {
      started: "Clock in",
      paused: "Break started",
      resumed: "Break ended",
      ended: "Clock out",
    },
    unsent: "Saved on this phone. It will be sent when there is a connection.",
    refused: "The office's system did not accept this entry.",
    refusals: {
      not_scheduled:
        "You had no shift on that job then. Message the office on WhatsApp to add your hours.",
      time_in_future:
        "This phone's clock was ahead. Set the time automatically and ask the office to add your hours.",
      session_already_open:
        "You were already on the clock. Ask the office to check your hours.",
      no_open_session:
        "You were not on the clock then. Ask the office to check your hours.",
      not_permitted:
        "That job is closed. Message the office on WhatsApp to add your hours.",
      other: (code) => `Ask the office to add your hours. Tell them: ${code}.`,
    },
  },
  sync: {
    upToDate: "Everything is sent.",
    unsent: (count) =>
      count === 1 ? "1 entry not sent yet." : `${count} entries not sent yet.`,
    offline: "No connection. Your entries are saved on this phone.",
    working: "Sending…",
    paused:
      "Sending is paused by the office's system. Your entries are saved on this phone and go by themselves once it allows. There is nothing to do.",
    readOnly: "Sending is paused for now. Your entries are saved on this phone.",
    updateRequired: "Update the app to send your entries. They are saved on this phone.",
    signInAgain: "Sign in again to send your entries. They are saved on this phone.",
    wrongClock:
      "This phone's clock looks wrong. Set the time automatically in the phone's settings.",
    now: "Send now",
    check: "Check now",
    checking: "Checking…",
    chip: {
      sent: "Sent",
      saved: "Saved on phone",
      sending: "Sending",
      attention: "Not accepted",
    },
    refusedNews: (count) =>
      count === 1
        ? "The office's system did not accept an entry. Tap Not accepted to see why."
        : `The office's system did not accept ${count} entries. Tap Not accepted to see why.`,
    waitingTitle: "Your entries",
    nothingWaiting: "Nothing is waiting on this phone.",
    close: "Close",
  },
  week: {
    title: "Week",
    updated: (age) => `Updated ${age}.`,
    never: "Not loaded on this phone yet.",
    stale: "This may be out of date. Connect to check it.",
    refresh: "Check now",
    shifts: "Your shifts, the next two weeks",
    empty: "You have no shifts. Message the office on WhatsApp.",
    emptyNoChat: "You have no shifts. Ask the office.",
    today: "Today",
    hours: "Your hours, the last two weeks",
    noHours: "No hours to show.",
    open: "On the clock",
    unscheduled: "Not on the schedule: the office may check it.",
    dayTotal: (hours) => `${hours} in all`,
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
  },
  crew: {
    title: "Crew",
    offline:
      "Crew needs a connection. Nothing is shown until this phone reaches the office.",
    empty: "Nobody has a shift or has clocked in today.",
    refresh: "Check now",
    byPerson: "By person",
    byJob: "By job",
    status: {
      working: "On the clock",
      break: "On a break",
      late: "Late",
      expected: "Expected",
      done: "Done",
    },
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
      close: "Close",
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
    },
    refusal: {
      schedule: "They already have a shift at that time.",
      user_inactive: "This person is deactivated.",
      user_admin: "This person is an admin. An admin has no shifts.",
      job_archived: "This job is archived.",
      same_job: "They are already on that job.",
      started: "They clocked in on that shift after the time you chose.",
      failed: "That did not go through. Check your connection and try again.",
    },
    job: {
      here: "Here now",
      nobodyHere: "Nobody is on the clock here.",
      scheduled: "Also here today",
      located: "This jobsite has a location.",
      notLocated: "This jobsite has no location yet.",
      setLocation: "Set the jobsite's location here",
      confirmTitle: "Set the location here?",
      confirmBody: (job) =>
        `Where you are standing becomes the location of ${job}. A clock-in more than 200 m away is flagged for the office.`,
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
      failed: "That did not go through. Check your connection and try again.",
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
    onBreakAt: (job, since) => `On a break. ${job}, since ${since}`,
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
    signInPhone: "Sign-in number",
    signInEmail: "Sign-in email",
    signInByOffice: "You sign in with this. The office changes it.",
    nameByOffice: "The office changes it.",
    signInBySupport:
      "You sign in with this. Ask TRADER support to change it: support@jpteq.app",
    notLoaded:
      "Your details could not load: this phone could not reach the office. Connect and try again.",
    save: "Save",
    saved: "Saved.",
    saveFailed: "That did not go through. Check your connection and try again.",
    build: (build) => `Build ${build}`,
    testReportSent: "Test report sent.",
  },
};
