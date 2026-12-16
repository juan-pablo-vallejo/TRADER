-- Whether an admin turned the clock by notification on for a worker: off for everyone until
-- one does. Additive only; a constant default writes no row.
SET LOCAL lock_timeout = '3s';--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "arrival_offer" boolean DEFAULT false NOT NULL;
