// The ids of the rows the harness's own companies hold (look-rows.ts writes them), the same
// in every run: the catalogue opens a person, a job or an invoice by its address, and finds a
// shift's card, without looking for it. Kept apart, so a page's steps load none of the API.
const id = (n: number) =>
  `019a4a00-0000-7000-8000-0000000e${n.toString(16).padStart(4, "0")}`;

const ids = <K extends string>(from: number, ...names: K[]) =>
  Object.fromEntries(names.map((name, i) => [name, id(from + i)])) as Record<K, string>;

// No row's, in any company.
export const NOBODYS = id(0xffff);

export const COMPANY = ids(0x1000, "busy", "crowded", "quiet");

// Each signs in at `<name>@look.invalid`.
export const PERSON = ids(
  0x1100,
  // The busy company's. On the clock; on a break; on it since yesterday; done for the day.
  "rosa",
  "dev",
  "grace",
  "paul",
  // Late, by email alone; late, with a number; expected at four; an admin since today.
  "nina",
  "hugo",
  "iris",
  "walt",
  // Deactivated.
  "noel",
  // Invited, and how: the message copied, an email that failed, an email that went.
  "abel",
  "tess",
  "ben",
  // The crowded company's: one evening of short shifts, and three who are late.
  "kit",
  "joan",
  "omar",
  "lena",
  // The quiet company's one worker, with no shift and no hours.
  "sol",
);

// The dock's is deactivated.
export const CUSTOMER = ids(
  0x1200,
  "alder",
  "harbor",
  "cedar",
  "mill",
  "dock",
  "wharf",
  "calm",
);

export const JOB = ids(
  0x1300,
  // Someone on it and hours with no invoice; hours and a draft.
  "elm",
  "lofts",
  // Closed: an invoice to be paid, one paid, no hours at all, one of each other kind.
  "school",
  "mill",
  "quarry",
  "row",
  // Open with nothing planned; planned with no location; archived, as its customer is.
  "porch",
  "fence",
  "dock",
  "calm",
);

export const INVOICE = ids(
  0x1400,
  "draft",
  "blank",
  "sent",
  "overdue",
  "part",
  "paid",
  "void",
  "reversed",
  "crowded",
);

// Today's shifts of the busy company that a panel is opened on: Rosa's, under way; Paul's
// last, over; Iris's, still to come.
export const SHIFT = ids(0x1500, "rosa", "paul", "iris");
