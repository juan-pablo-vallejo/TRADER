import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  pgTable,
  integer,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import { companies } from "./companies";
import { userRole } from "./enums";
import { createdAt, deactivatedAt, id, updatedAt } from "./shared";

// A person with their own login. Authentication lives behind the identity adapter; this table
// holds the facts the provider does not own: company, role, a person's state.
export const users = pgTable(
  "users",
  {
    id,
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id),
    // What the identity adapter hands the API: the provider's subject, not a Clerk id. NULL
    // until the invited person first signs in. Globally unique, so one login is one company and
    // the tenant is resolved from this single lookup; a person at two contractors
    // is two logins, and relaxing this is a constraint drop and a decision.
    identitySubject: text("identity_subject"),
    // An invitation join key: the address a one-time code is
    // sent to. Unique per company without regard to case; stored as given. NULL for a person
    // invited by number alone, as workers are; users_sign_in_address_present keeps one of the
    // two on every row.
    email: text("email"),
    name: text("name").notNull(),
    // Contact data an admin writes for themselves (me.update); it identifies nobody. A
    // worker's is written by no one any more: Today's WhatsApp takes the sign-in number first.
    phone: text("phone"),
    // The second invitation join key: the mobile number a one-time code is sent to, E.164,
    // United States and Canada only. Written by
    // people.invite and by nothing else. Unique per company, as the email is.
    signInPhone: text("sign_in_phone"),
    role: userRole("role").notNull().default("worker"),
    // Whether this person's clock taps are stamped with a location. NULL is "as the
    // company" (companies.location_stamps). Written by people.setLocationStamps and nothing else.
    locationStamps: boolean("location_stamps"),
    // Whether an admin turned the clock by notification on for this worker. The phone still
    // asks the person before it starts, and the office is never told what they answered.
    // Written by people.setArrival, and turned off by people.setRole as a person is made admin.
    arrivalOffer: boolean("arrival_offer").notNull().default(false),
    // An email the person is adding to a login that has none, until they prove it: the
    // address, a hash of the code sent to it, when the code stops working and how many wrong
    // codes have been tried. Written by me.sendEmailCode and me.addEmail and by nothing else
    // (packages/api, me/add-email.ts); cleared once the email is the person's.
    emailClaim: text("email_claim"),
    emailClaimCodeHash: text("email_claim_code_hash"),
    emailClaimSentAt: timestamp("email_claim_sent_at", { withTimezone: true }),
    emailClaimTries: integer("email_claim_tries").notNull().default(0),
    deactivatedAt,
    createdAt,
    updatedAt,
  },
  (t) => [
    // Every composite foreign key that carries company_id rests on this pair.
    unique("users_company_id_id_unique").on(t.companyId, t.id),
    unique("users_identity_subject_unique").on(t.identitySubject),
    uniqueIndex("users_company_id_lower_email_idx").on(
      t.companyId,
      sql`lower(${t.email})`,
    ),
    check("users_name_not_blank", sql`btrim(${t.name}) <> ''`),
    check("users_email_not_blank", sql`btrim(${t.email}) <> ''`),
    unique("users_company_id_sign_in_phone_unique").on(t.companyId, t.signInPhone),
    check(
      "users_sign_in_address_present",
      sql`${t.email} IS NOT NULL OR ${t.signInPhone} IS NOT NULL`,
    ),
    check("users_sign_in_phone_e164", sql`${t.signInPhone} ~ '^\\+1[2-9][0-9]{9}$'`),
  ],
);
