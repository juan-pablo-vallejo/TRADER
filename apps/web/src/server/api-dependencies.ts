// What the API is given on this host: the database, the identity adapter, the mail and
// places services, the error reporter. One object, for the one HTTP entry point
// (app/api/trpc/[trpc]/route.ts) and for a page's first read on the server
// (first-read.tsx), so a call made either way runs with the same identity, gates and
// services. Read per request where a value can change (each dependency's own note).
import { after } from "next/server";

import { getAppUrl } from "./addresses";
import { webClosed, webDemo } from "./clerk-demo";
import { getDb } from "./db";
import { webDirectory } from "./directory";
import { originsFrom } from "./edge";
import { answersTimings } from "./environment";
import { logToStdout } from "./handler";
import { webIdentity } from "./identity";
import { identityMode } from "./identity-mode";
import { webMailer } from "./mailer";
import { webGeocoder } from "./places";
import { webReporter } from "./reporter";

export const apiDependencies = {
  getDb,
  identity: webIdentity,
  directory: webDirectory,
  mailer: webMailer,
  // Under the development identity nothing is mailed: the phone's stand-in code proves it.
  emailCode: () => (identityMode(process.env) === "dev" ? "123456" : null),
  getAppUrl: () => getAppUrl(process.env),
  demo: webDemo,
  closed: webClosed,
  geocoder: webGeocoder,
  // A refresh of Google's places after an admin's read, once its answer has gone
  // (packages/api, jobs/refresh.ts).
  later: (work: () => Promise<void>) => after(work),
  reporter: webReporter,
  edge: { authorizedOrigins: originsFrom(process.env) },
  // Each call's line to the log.
  logCall: logToStdout,
  timingHeaders: () => answersTimings(process.env),
};
