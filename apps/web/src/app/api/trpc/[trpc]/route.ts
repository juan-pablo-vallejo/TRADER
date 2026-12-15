// /api/trpc, the one HTTP entry point of the API. On the Node
// runtime, because the pool and `pg` need it; dynamic, because every answer is per request.
import { after } from "next/server";

import { getAppUrl } from "../../../../server/addresses";
import { webClosed, webDemo } from "../../../../server/clerk-demo";
import { getDb } from "../../../../server/db";
import { webDirectory } from "../../../../server/directory";
import { originsFrom } from "../../../../server/edge";
import { answersTimings } from "../../../../server/environment";
import { createTrpcHandler, logToStdout } from "../../../../server/handler";
import { webIdentity } from "../../../../server/identity";
import { identityMode } from "../../../../server/identity-mode";
import { webMailer } from "../../../../server/mailer";
import { webGeocoder } from "../../../../server/places";
import { webReporter } from "../../../../server/reporter";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const handler = createTrpcHandler({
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
  later: (work) => after(work),
  reporter: webReporter,
  edge: { authorizedOrigins: originsFrom(process.env) },
  // Each call's line to the log.
  logCall: logToStdout,
  timingHeaders: () => answersTimings(process.env),
});

export { handler as GET, handler as POST };
