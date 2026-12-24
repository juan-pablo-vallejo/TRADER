// A job's facts as its form holds them, each as its field's text, blank meaning none; what
// the server had there, told with a save (record-form.ts); and how each is said when another
// screen changed it. Pure.
import { locationText, radiusText } from "./location";

export type Facts = {
  customerId: string;
  name: string;
  address: string;
  notes: string;
  location: string;
  radiusM: string;
};

type Job = {
  customer: { id: string; name: string };
  name: string;
  address: string | null;
  notes: string | null;
  location: { lat: number; lng: number; radiusM: number } | null;
};

export const factsOf = (job: Job): Facts => ({
  customerId: job.customer.id,
  name: job.name,
  address: job.address ?? "",
  notes: job.notes ?? "",
  location: locationText(job.location),
  radiusM: radiusText(job.location),
});

// The pair and the circle around it are two facts, and a job with no location has neither.
export const factsSeen = (job: Job) => ({
  customerId: job.customer.id,
  name: job.name,
  address: job.address,
  notes: job.notes,
  location: job.location && { lat: job.location.lat, lng: job.location.lng },
  radiusM: job.location?.radiusM ?? null,
});

// The customer by name, and no circle where there is none, though its field starts at one.
export const factsSaid = (job: Job): Facts => ({
  ...factsOf(job),
  customerId: job.customer.name,
  radiusM: job.location === null ? "" : radiusText(job.location),
});
