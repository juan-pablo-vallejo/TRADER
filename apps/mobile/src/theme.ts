// The phone app's tokens: color, type, layout and spacing. Light theme only. Text is never
// under `secondary` (15 pt), a target never under 48 pt, the primary button 56 pt.
// Color: where a name is the office's too (apps/web/src/app/theme.css), the same value; a
// test fails when the two differ (apps/web/test/theme.test.ts). The phone is on D'Sierra's
// own scheme, as their homepage and sign-in are: their red for an action, their navy for
// what is chosen, a link, the active tab and a control's edge. Red never sits on navy
// (2.63:1). The office is on the same scheme; the status tones are shared.
export const color = {
  ink: "#111827",
  inkSecondary: "#4B5563",
  canvas: "#F5F6F8",
  surface: "#FFFFFF",
  // A hairline between things.
  border: "#D9DCE3",
  // The edge of a control, a field's included: the navy, 3:1 and more on white and canvas.
  controlBorder: "#140064",
  // An action: a primary button, white on their red (6.57:1), darker while pressed.
  primary: "#BC0C0C",
  primaryPressed: "#9A0A0A",
  onPrimary: "#FFFFFF",
  // What is chosen, a link, the active tab: their navy, and its lightest tint behind a
  // chosen row.
  action: "#140064",
  actionPressed: "#0D0041",
  onAction: "#FFFFFF",
  actionTint: "#E3E0EC",
  brand: "#BC0C0C",
  brandNavy: "#140064",
  // Their navy's palest tint, a page under a navy band; and the quieter white on the navy.
  brandNavyTint: "#F3F2F7",
  onBrandNavySoft: "#BDB8D4",
  muted: "#6B7280",
  // Five status tones, each an ink on its tint. Never color alone: an icon and a word too.
  neutralInk: "#374151",
  neutralTint: "#EEF0F3",
  activeInk: "#2808AC",
  activeTint: "#EEEBFA",
  doneInk: "#166534",
  doneTint: "#E3F2E8",
  attentionInk: "#92400E",
  attentionTint: "#FBEFD9",
  problemInk: "#991B1B",
  problemTint: "#FBE6E6",
} as const;

// A card lifted off the page by a faint shadow of their navy.
export const lift = {
  shadowColor: color.brandNavy,
  shadowOpacity: 0.08,
  shadowRadius: 12,
  shadowOffset: { width: 0, height: 4 },
  elevation: 2,
} as const;

// How far a style grows with the phone's text size, at most: past it a long word no longer
// fits the smallest phone's line and breaks inside itself. Body text and labels to 2.3
// times (more than WCAG's 200%), a heading (20 pt and up) to twice its size, so it is never
// smaller than the text under it, display type (a band's title) half again.
// A tab's word grows half again at most: an admin's five share a small phone's width, and the
// bar grows by the same measure so the word is never squeezed out under its icon.
// A mark grows with the words it leads until it is as large as they are.
// The clock's timer a quarter: "10:00:00" grown further would run past the screen.
export const grows = {
  body: 2.3,
  heading: 2,
  display: 1.5,
  tab: 1.5,
  mark: 1.7,
  timer: 1.25,
} as const;

export const space = { 1: 4, 2: 8, 3: 12, 4: 16, 6: 24 } as const;

export const size = {
  target: 48,
  primary: 56,
  // A row of a list, at least.
  row: 64,
  radiusCard: 8,
  radiusPrimary: 12,
  // A pill's ends: round at any height.
  radiusPill: 999,
  // The chip under a title: round while its word keeps to one line, and with the word on two
  // the corners still clear of it.
  radiusChip: 32,
  // D'Sierra's mark on sign-in, on its rounded tile: whole; on a narrow screen and at the
  // largest text; and on a low screen and beside the code page's title.
  mark: 88,
  markSmall: 56,
  markLow: 48,
  radiusMark: 20,
  radiusMarkSmall: 12,
  // A sheet's two upper corners.
  radiusSheet: 16,
  // The code field at sign-in, taller than a field for its larger digits.
  codeField: 64,
  // The field for a number or an email at sign-in on a low screen; elsewhere `primary`.
  fieldLow: 52,
  // The navy band of a page that asks for a permission, at its tallest: where the page's
  // words are long, and where they are few. The sign in its free part, smaller where that is
  // low.
  bandTall: 400,
  bandTallest: 500,
  sign: 96,
  signLow: 64,
  // The words beside the timer on a break, on two lines: the longer is "trabajadas antes".
  besideTimer: 120,
  // A short act beside a long one, at least: "PDF", and a form's "Cancel".
  beside: 112,
  cancel: 104,
  // The word before a time's own arrows, so two of them line up.
  stepLabel: 72,
} as const;

// A sheet's greatest share of the screen, while no keyboard is up; a form with a list in it
// stands that tall from the start (ui/sheet.tsx).
export const sheetShare = "88%";

// Times, in milliseconds. `settle`: how long a sheet has stood before its act takes a press.
// `settleLate`: the same for the links of sign-in's code page, which comes once the code has
// gone out: by then an impatient second press comes later than a quick one.
// `in` and `out`: how long something fades, coming and going (motion.ts). `toast`: how long a
// message with Undo stands (ui/toast.tsx). `wait`: how long an answer is awaited before
// something is drawn in its place (ui/still.tsx). `tint`: how long the chip's ground takes to
// become another (ui/sync-chip.tsx).
export const time = {
  settle: 500,
  settleLate: 1000,
  in: 180,
  out: 100,
  toast: 8000,
  wait: 300,
  tint: 140,
} as const;

// The fade over what stands still at a foot (ui/foot.tsx), from nothing to the ground the
// foot stands on: a page's, `color.brandNavyTint`, or a sheet's, `color.surface`.
export const fade = {
  height: 20,
  page: "linear-gradient(#F3F2F700, #F3F2F7)",
  sheet: "linear-gradient(#FFFFFF00, #FFFFFF)",
} as const;

// An icon: beside a small word, a status word, a line of body text, a row's choice mark, a
// control's own glyph.
export const icon = {
  small: 16,
  status: 18,
  line: 20,
  row: 22,
  control: 24,
} as const;

// A control's and a card's edge; and the ring a focused control wears, as wide as the gap
// between it and the control, following the control's corners.
export const border = { hairline: 1, focus: 2 } as const;

// The ink behind an open sheet: the page shows through, dimmed.
export const scrim = "rgba(17, 24, 39, 0.4)";

// A still bar on the navy (ui/still.tsx): white at 20%, as the office's.
export const stillOnNavy = "#FFFFFF33";

export const type = {
  title: { fontSize: 24, lineHeight: 30, fontWeight: "600" },
  heading: { fontSize: 20, lineHeight: 26, fontWeight: "600" },
  body: { fontSize: 17, lineHeight: 24, fontWeight: "400" },
  bodyStrong: { fontSize: 17, lineHeight: 24, fontWeight: "600" },
  secondary: { fontSize: 15, lineHeight: 20, fontWeight: "400" },
  // A screen's title on the navy band: Bodoni Moda, as D'Sierra's wordmark and homepage
  // headings are. The face draws its own weight; none is asked. Android draws nothing of a
  // letter past its line, so its line also holds the tail of a "y" (ui/band.tsx).
  display: {
    fontSize: 30,
    lineHeight: 36,
    fontFamily: "BodoniModa_700Bold",
    fontWeight: "normal",
  },
  displayAndroid: { lineHeight: 40 },
  // The running clock, the sign-in heading and the typed code: sizes no other text takes.
  timer: { fontSize: 56, lineHeight: 64, fontWeight: "600" },
  signInHeading: { fontSize: 32, lineHeight: 38 },
  signInHeadingAndroid: { lineHeight: 43 },
  // D'Sierra's name over that heading, in the same face, with room for its tails.
  company: { fontSize: 20, lineHeight: 27 },
  companySmall: { fontSize: 17, lineHeight: 23 },
  code: { fontSize: 22, letterSpacing: 6 },
  // What a group is, in words over it: a field, a card, a sheet's entries.
  label: { fontSize: 15, lineHeight: 20, fontWeight: "600" },
} as const;
