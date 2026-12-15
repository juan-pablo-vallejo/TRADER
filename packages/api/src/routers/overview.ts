// The company's today, for the Crew tab and the office. Admin only, at the gate: a worker
// sees their own day in the pull and nobody else's anywhere. Google's places are refreshed
// after it answers (jobs/refresh.ts).
import { roleProcedureThen, router } from "../core/trpc";
import { refreshAfter } from "../jobs/refresh";
import { overviewToday, todayOutput } from "../overview/today";

export const overviewRouter = router({
  today: roleProcedureThen(refreshAfter, "admin")
    .output(todayOutput)
    .query(({ ctx }) => overviewToday(ctx.tx, ctx.user)),
});
