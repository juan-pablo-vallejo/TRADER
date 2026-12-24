// Jobs. Admin only, at the gate; the customer and invoice rules
// and the target's visibility are judged inside each writer under its locks. create and
// update first ask Google for an address, before their transaction opens (jobs/write.ts
// lookUp, lookUpAgain); list refreshes Google's places after it answers (jobs/refresh.ts).
import { listJobsWithHours, listWithHoursOutput } from "../jobs/hours";
import { readInput, readJobPage, readOutput } from "../jobs/read";
import { refreshAfter } from "../jobs/refresh";
import {
  createInput,
  createJob,
  createOutput,
  lookUp,
  lookUpAgain,
  setJobStatus,
  setStatusInput,
  setStatusOutput,
  setJobLocation,
  setLocationInput,
  setLocationOutput,
  updateInput,
  updateJob,
  updateOutput,
} from "../jobs/write";
import {
  preparedRoleProcedure,
  roleProcedure,
  roleProcedureThen,
  router,
} from "../core/trpc";

export const jobRouter = router({
  list: roleProcedureThen(refreshAfter, "admin")
    .output(listWithHoursOutput)
    .query(({ ctx }) => listJobsWithHours(ctx.tx, ctx.user)),
  read: roleProcedure("admin")
    .input(readInput)
    .output(readOutput)
    .query(({ ctx, input }) => readJobPage(ctx.tx, ctx.user, input)),
  create: preparedRoleProcedure(createInput, lookUp, "admin")
    .output(createOutput)
    .mutation(({ ctx, input }) =>
      createJob(ctx.tx, ctx.user, input, ctx.prepared ?? undefined),
    ),
  update: preparedRoleProcedure(updateInput, lookUpAgain, "admin")
    .output(updateOutput)
    .mutation(({ ctx, input }) =>
      updateJob(ctx.tx, ctx.user, input, ctx.prepared ?? undefined),
    ),
  setLocation: roleProcedure("admin")
    .input(setLocationInput)
    .output(setLocationOutput)
    .mutation(({ ctx, input }) => setJobLocation(ctx.tx, ctx.user, input)),
  setStatus: roleProcedure("admin")
    .input(setStatusInput)
    .output(setStatusOutput)
    .mutation(({ ctx, input }) => setJobStatus(ctx.tx, ctx.user, input)),
});
