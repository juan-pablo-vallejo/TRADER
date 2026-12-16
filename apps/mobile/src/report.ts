// Errors from the phone reach Sentry through this file and no other. With no DSN in the
// build (`EXPO_PUBLIC_SENTRY_DSN` blank, as on a development machine) nothing is started
// and every function here does nothing: silent, never a failure of its own.
//
// Sentry looks up the address a report arrives from and keeps its country, region and city
// (`user.geo`), though it stores no address and the app sends none; the privacy policy says
// so.
//
// Errors only. No tracing, no session tracking, no replay, no logs, no screenshot, no
// breadcrumbs, no failed-request capture, and no personal data switch; then, as the net
// under those, every event from JavaScript is rebuilt from an allow-list (report-event.ts).
// A crash in native code is reported by the platform's own SDK and does not pass that
// allow-list: it carries the device's model and system version and the native stack, and
// with the switches below nothing the app holds.
import * as Sentry from "@sentry/react-native";
import type { ComponentType } from "react";

import { BUILD, environment, sentryDsn } from "./config";
import { onPurposeAllowed, scrubEvent, screenTag } from "./report-event";
import type { Stage } from "./sync/failures";

export const reporting = sentryDsn !== null;

export function startReporting(): void {
  if (sentryDsn === null) return;
  Sentry.init({
    dsn: sentryDsn,
    environment: environment ?? "development",
    sendDefaultPii: false,
    maxBreadcrumbs: 0,
    tracesSampleRate: 0,
    enableAutoPerformanceTracing: false,
    enableAutoSessionTracking: false,
    enableCaptureFailedRequests: false,
    enableUserInteractionTracing: false,
    enableAppHangTracking: false,
    attachScreenshot: false,
    attachViewHierarchy: false,
    attachStacktrace: false,
    enableLogs: false,
    beforeSend: (event) => scrubEvent(event),
    beforeBreadcrumb: () => null,
    initialScope: { tags: { build: String(BUILD) } },
  });
}

// The screen a report is from. Called as the route changes.
export function reportScreen(pathname: string): void {
  if (!reporting) return;
  Sentry.setTag("screen", screenTag(pathname));
}

// A sync call that failed for a reason other than no connection (sync/failures.ts decides
// which, and that each is said once).
export function reportSyncFailure(stage: Stage, kind: string, error: unknown): void {
  if (!reporting) return;
  Sentry.captureException(error, {
    tags: { sync_stage: stage, sync_failure: kind },
    fingerprint: ["sync", stage, kind],
  });
}

// A tap the phone's own store would not write (sync/capture.ts): nothing was saved, and
// the person was told to try again.
export function reportCaptureFailure(error: unknown): void {
  if (!reporting) return;
  Sentry.captureException(error, { fingerprint: ["capture"] });
}

// Signing out could not take the clock by notification off the phone (its regions, offers or
// kept state): the sign-out went on, and what was left is worth knowing.
export function reportSignOutFailure(error: unknown): void {
  if (!reporting) return;
  Sentry.captureException(error, { fingerprint: ["sign-out"] });
}

// A screen that threw, caught by a fallback screen (ui/fallback.tsx): the person was shown
// what happened and a way on.
// Answers the report's id, which the fallback shows as the reference a person can read to
// support: it finds this report and says nothing about them. Null with no reporting.
export function reportScreenFailure(error: unknown): string | null {
  if (!reporting) return null;
  return Sentry.captureException(error, { fingerprint: ["screen"] });
}

// What a fallback screen shows as its reference: the report's id, else, on a build that
// reports nothing, the error's own words.
export const failureReference = (id: string | null, error: Error): string =>
  id ?? error.message;

// A report made on purpose, to see one arrive with a readable stack. A staging build's
// alone: Me offers it on a long press of the build's number.
// Thrown and caught, so it carries a stack of its own and the app goes on.
export const reportsOnPurpose = reporting && onPurposeAllowed(environment);
export function reportOnPurpose(): void {
  if (!reportsOnPurpose) return;
  try {
    throw new Error("a report made on purpose");
  } catch (error) {
    Sentry.captureException(error, { fingerprint: ["on-purpose"] });
  }
}

// The root layout, wrapped as Sentry asks, only where reporting is on.
export const withReporting = <P extends Record<string, unknown>>(
  component: ComponentType<P>,
): ComponentType<P> => (reporting ? Sentry.wrap(component) : component);
