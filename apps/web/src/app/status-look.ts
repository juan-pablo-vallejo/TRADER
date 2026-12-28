// How a record's status is drawn: its tone (status-badge.tsx), and whether it is a badge or
// `plain`, its word after its mark alone. A badge is for what is still open or asks for
// something; a finished state asks for nothing and is plain. The tone cannot tell the two
// apart: an archived job is as neutral as a deactivated person, and only the second is a
// badge. One table for the lists, the records' own pages and a job's invoices.
import type {
  INVITATION_STATUSES,
  InvoiceStatus,
  JOB_STATUSES,
} from "@trader/api/contract";

import type { Look } from "./status-badge";

// `not_sent` stands beside an open invoice's own status: no email has gone for it.
export const INVOICE_LOOK: Record<InvoiceStatus | "not_sent", Look> = {
  draft: { tone: "attention" },
  issued: { tone: "active" },
  partly_paid: { tone: "active" },
  paid: { tone: "done", plain: true },
  overdue: { tone: "problem" },
  void: { tone: "neutral", plain: true },
  not_sent: { tone: "neutral", plain: true },
};

export const JOB_LOOK: Record<(typeof JOB_STATUSES)[number], Look> = {
  open: { tone: "active" },
  complete: { tone: "done", plain: true },
  archived: { tone: "neutral", plain: true },
};

export const CUSTOMER_LOOK: Record<"active" | "deactivated", Look> = {
  active: { tone: "done", plain: true },
  deactivated: { tone: "neutral" },
};

// Where a person's invitation is, until they are deactivated.
export const PERSON_LOOK: Record<
  (typeof INVITATION_STATUSES)[number] | "deactivated",
  Look
> = {
  not_sent: { tone: "neutral" },
  sent: { tone: "attention" },
  verified: { tone: "done", plain: true },
  deactivated: { tone: "neutral" },
};
