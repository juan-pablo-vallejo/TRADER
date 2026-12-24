-- The work date an invoice line's hours were copied from, so the office can say which days
-- are billed already. Additive only: no line written before it names a day, and none is
-- given one.
SET LOCAL lock_timeout = '3s';--> statement-breakpoint
ALTER TABLE "invoice_line_items" ADD COLUMN "work_date" date;
