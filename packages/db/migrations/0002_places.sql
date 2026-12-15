-- A jobsite's location by where it came from: Google's Geocoding (with the place's id, and
-- when its coordinates were read), a pasted link or pair, or the phone. Additive only.
SET LOCAL lock_timeout = '3s';--> statement-breakpoint
CREATE TYPE "public"."location_source" AS ENUM('google', 'pasted', 'phone');--> statement-breakpoint
ALTER TABLE "jobs" ADD COLUMN "location_source" "location_source";--> statement-breakpoint
ALTER TABLE "jobs" ADD COLUMN "located_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "jobs" ADD COLUMN "place_id" text;
