// /api/trpc, the one HTTP entry point of the API. On the Node
// runtime, because the pool and `pg` need it; dynamic, because every answer is per request.
import { apiDependencies } from "../../../../server/api-dependencies";
import { createTrpcHandler } from "../../../../server/handler";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const handler = createTrpcHandler(apiDependencies);

export { handler as GET, handler as POST };
