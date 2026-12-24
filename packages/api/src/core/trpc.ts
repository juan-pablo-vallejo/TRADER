// tRPC with superjson (Dates survive the wire) and the protected procedure: one transaction
// per procedure call, in which the request is authenticated, its tenant established, and the
// procedure run. Nothing a client sends names a company, a role or a subject.
import { assertRuntimeRole, metered } from "@trader/db";
import { initTRPC, TRPCError } from "@trpc/server";
import { sql } from "drizzle-orm";
import superjson from "superjson";
import type { z } from "zod";

import type { Db } from "@trader/db";

import type { CallerTimeouts, CallerWaits, Context, Tx } from "./context";
import type { Refusal } from "./observe";
import type { VerifiedIdentity } from "./identity";
import { BindConflict, resolveUser, type AppUser } from "./resolve-user";

// One message for every way of not being a signed-in, active, invited user, so a response
// never says whether an invitation exists.
const UNAUTHORIZED_MESSAGE = "Sign-in required.";
export const unauthorized = () =>
  new TRPCError({ code: "UNAUTHORIZED", message: UNAUTHORIZED_MESSAGE });

// One message for every gate, naming no role, so a denial never says what would be admitted.
// Exported so a procedure's own resource checks answer exactly as a gate does.
const FORBIDDEN_MESSAGE = "Not permitted.";
export const forbidden = () =>
  new TRPCError({ code: "FORBIDDEN", message: FORBIDDEN_MESSAGE });

const t = initTRPC.context<Context>().create({
  transformer: superjson,
  // An internal error's message and stack can carry SQL or row data; a client gets neither.
  errorFormatter({ shape }) {
    if (shape.data.code !== "INTERNAL_SERVER_ERROR") return shape;
    return {
      ...shape,
      message: "Internal server error.",
      data: { ...shape.data, stack: undefined },
    };
  },
});

export const router = t.router;
export const createCallerFactory = t.createCallerFactory;

// The base every gate builds on, so every call is measured once, outermost: its wall time
// and the statements it sent, gate and transaction included, as one line to the context's
// observer (observe.ts). A middleware's `next()` answers a failure as { ok: false } rather
// than throwing, so a refused call is measured too. Observing never changes an answer.
// What the call refuses as data is collected through `refused`, one per refusal.
const measuredProcedure = t.procedure.use(async ({ ctx, path, type, next }) => {
  const started = performance.now();
  const refusals: Refusal[] = [];
  const refused = (r: Refusal) => {
    refusals.push(r);
  };
  const { value: result, statements } = await metered(() => next({ ctx: { refused } }));
  try {
    ctx.observe({
      requestId: ctx.requestId,
      path,
      type,
      ms: Math.round((performance.now() - started) * 10) / 10,
      statements,
      ok: result.ok,
      code: result.ok ? null : result.error.code,
      refusals,
    });
  } catch {
    // An observer that fails loses a line, never a call.
  }
  return result;
});

export const publicProcedure = measuredProcedure;

// Invariant 5: the server checks its database role once when it starts and refuses to serve
// if that role could get around row-level security. "Starts" is a server instance's first
// database use: the check (db guard.ts: not a superuser, no BYPASSRLS, every company table
// forced) runs in a transaction of its own, a pass is remembered for that pool, and a fail
// is not, so the instance refuses every call until the role is right and asks again each
// time. Never at module load, so a build never connects. /api/ready keeps a check of its own.
const roleChecked = new WeakMap<Db, Promise<void>>();

export function runtimeRoleChecked(db: Db): Promise<void> {
  let check = roleChecked.get(db);
  if (check === undefined) {
    check = db.transaction((tx) => assertRuntimeRole(tx));
    roleChecked.set(db, check);
    check.catch(() => roleChecked.delete(db));
  }
  return check;
}

// The protected sequence, in one transaction of its own: settings cleared, the identity
// resolved (or bound) to an active user, the identity cleared and the
// tenant set; then `body` runs in that transaction, which commits when it returns and rolls back
// when it throws. The protected procedure runs it once per call; sync.push once per record
// (sync/push.ts), so a record's authority is re-read every time.
export type { CallerTimeouts };

export async function inCallerTransaction<T>(
  db: Db,
  identity: VerifiedIdentity,
  body: (tx: Tx, user: AppUser) => Promise<T>,
  waits: CallerWaits,
): Promise<T> {
  await runtimeRoleChecked(db);
  try {
    return await db.transaction(async (tx) => {
      // First statement: a pooled connection may carry session-level values; these
      // transaction-local ones override them until this transaction ends.
      await tx.execute(sql`
        select set_config('app.company_id', '', true),
          set_config('app.identity_subject', '', true),
          set_config('app.identity_email', '', true),
          set_config('app.identity_phone', '', true)
      `);
      // Bounded waits before anything can wait: a first sign-in's bind can queue on a users
      // row, and nothing else would cap it.
      if (waits !== "inherit") {
        await tx.execute(sql`
          select set_config('lock_timeout', ${waits.lockTimeout}, true),
            set_config('statement_timeout', ${waits.statementTimeout}, true)
        `);
      }
      await tx.execute(sql`
        select set_config('app.identity_subject', ${identity.subject}, true),
          set_config('app.identity_email', ${identity.email ?? ""}, true),
          set_config('app.identity_phone', ${identity.phone ?? ""}, true)
      `);
      const user = await resolveUser(tx, identity);
      if (user === null) throw unauthorized();
      // Identity settings off before the tenant goes on: the guard (users_identity_guard) refuses every
      // update but the bind while any is present.
      await tx.execute(sql`
        select set_config('app.identity_subject', '', true),
          set_config('app.identity_email', '', true),
          set_config('app.identity_phone', '', true),
          set_config('app.company_id', ${user.companyId}, true)
      `);
      return body(tx, user);
    });
  } catch (error) {
    if (error instanceof BindConflict) throw unauthorized();
    throw error;
  }
}

// Every protected call's waits are bounded: without a bound, one stalled writer holding a
// worker's timeline lock or a users row queues every later call until the pool is empty.
// Generous beside sync's, because an office call is one person waiting at a screen, not a
// device that retries: 5 s for a lock, 20 s on a statement. A call that times out fails as
// an internal error and writes nothing.
export const PROTECTED_TIMEOUTS: CallerTimeouts = {
  lockTimeout: "5s",
  statementTimeout: "20s",
};

// The protected sequence around a procedure's `next`: one caller transaction, in which
// `enter` runs it with the transaction and the caller. Shared by every gate below.
function inProtected<R extends { ok: boolean }>(
  ctx: Pick<Context, "db" | "identity" | "waits">,
  enter: (tx: Tx, user: AppUser) => Promise<R>,
): Promise<R> {
  const { db, identity, waits } = ctx;
  if (identity === null) throw unauthorized();
  const run = async (tx: Tx, user: AppUser) => {
    const result = await enter(tx, user);
    // A failed procedure comes back as { ok: false }, not a throw; returning it would let
    // Drizzle commit whatever the procedure wrote before it failed.
    if (!result.ok) throw (result as unknown as { error: unknown }).error;
    return result;
  };
  return inCallerTransaction(db, identity, run, waits ?? PROTECTED_TIMEOUTS);
}

// tRPC merges this into the existing context ({ ...ctx, ...this }), so the pool and the
// identity are removed by value here, not only by type: a procedure has `tx` and nothing
// that could open a connection outside this transaction. The Demo sign-in's door and its
// code are for a caller with no session (routers/demo.ts): a signed-in procedure holds
// neither. Google and the work for after the answer are the gates' (preparedRoleProcedure,
// roleProcedureThen), outside the transaction: a procedure can ask Google nothing while it
// holds a lock.
const insideOnly = (tx: Tx, user: AppUser) => ({
  db: undefined,
  identity: undefined,
  waits: undefined,
  demo: undefined,
  geocoder: undefined,
  later: undefined,
  tx,
  user,
});

export const protectedProcedure = measuredProcedure.use(({ ctx, next }) =>
  inProtected(ctx, (tx, user) => next({ ctx: insideOnly(tx, user) })),
);

// sync.push's procedure: no transaction of its own. The call gets `runRecord`, which opens one
// caller transaction per record, and neither the pool nor the identity, removed by value as
// in the protected procedure. A call without an identity is UNAUTHORIZED before anything runs.
// Every record's transaction waits at most 2 s for a lock and 4 s on a statement, from its
// first statement on, identity resolution included: a record that
// times out is left out and retried.
export const SYNC_TIMEOUTS: CallerTimeouts = {
  lockTimeout: "2s",
  statementTimeout: "4s",
};

export const syncProcedure = measuredProcedure.use(({ ctx, next }) => {
  const { db, identity, waits } = ctx;
  if (identity === null) throw unauthorized();
  const runRecord = <T>(body: (tx: Tx, user: AppUser) => Promise<T>) =>
    inCallerTransaction(db, identity, body, waits ?? SYNC_TIMEOUTS);
  return next({
    ctx: {
      db: undefined,
      identity: undefined,
      waits: undefined,
      demo: undefined,
      runRecord,
    },
  });
});

// A role gate: procedure entry for the listed roles only, judged on the role resolved from the
// database inside the protected transaction. An allowlist, not a rank, so a role added to the
// enum later is admitted nowhere until a procedure names it. It checks entry only. A
// denial is a failed call, so the protected procedure rolls its transaction back.
type Roles = [AppUser["role"], ...AppUser["role"][]];

export const roleProcedure = (...allowed: Roles) => {
  const admitted = new Set(allowed);
  return protectedProcedure.use(({ ctx, next }) => {
    if (!admitted.has(ctx.user.role)) {
      throw forbidden();
    }
    return next();
  });
};

// A role gate with work for after the answer: once the call has succeeded and its
// transaction has committed, `then` is handed the request's context (the pool, the
// identity, the host's `later`) and the caller the gate admitted, to schedule what it
// will. It runs nothing itself.
export const roleProcedureThen = (
  then: (ctx: Context, user: AppUser) => void,
  ...allowed: Roles
) => {
  const admitted = new Set(allowed);
  return measuredProcedure
    .use(async ({ ctx, next }) => {
      let caller = null as AppUser | null;
      const result = await next({
        ctx: { admittedAs: (user: AppUser) => void (caller = user) },
      });
      if (result.ok && caller !== null) {
        try {
          then(ctx, caller);
        } catch {
          // Scheduling never changes an answer.
        }
      }
      return result;
    })
    .use(({ ctx, next }) =>
      inProtected(ctx, (tx, user) => next({ ctx: insideOnly(tx, user) })),
    )
    .use(({ ctx, next }) => {
      if (!admitted.has(ctx.user.role)) throw forbidden();
      ctx.admittedAs(ctx.user);
      return next();
    });
};

// A role gate whose call first asks something slow outside the database (Google, for
// job.create and job.update), so no transaction is open and no lock is held while it
// waits. `prepare` gets the parsed input, the context, and `admitted`: a caller transaction
// of its own that resolves the caller, refuses one outside `allowed` and answers what `read`
// reads as the one it admitted, for a question that costs money and must not be asked for
// anyone else (nor for the Demo company: jobs/write.ts). What `prepare` answers is the
// procedure's `prepared`; then the call runs as roleProcedure's would. The gates still
// answer before the input is judged: `prepare` sees the input only when it parses (it is
// skipped, with `null`, otherwise), and the procedure's own parse follows the gates.
export type Admitted = <T>(read: (tx: Tx, user: AppUser) => Promise<T>) => Promise<T>;

export const preparedRoleProcedure = <S extends z.ZodType, P>(
  input: S,
  prepare: (input: z.output<S>, ctx: Context, admitted: Admitted) => Promise<P>,
  ...allowed: Roles
) => {
  const admitted = new Set(allowed);
  return measuredProcedure
    .use(async ({ ctx, getRawInput, next }) => {
      const { db, identity, waits } = ctx;
      if (identity === null) throw unauthorized();
      const parsed = input.safeParse(await getRawInput());
      if (!parsed.success) return next({ ctx: { prepared: null } });
      const check: Admitted = (read) =>
        inCallerTransaction(
          db,
          identity,
          async (tx, user) => {
            if (!admitted.has(user.role)) throw forbidden();
            return read(tx, user);
          },
          waits ?? PROTECTED_TIMEOUTS,
        );
      const prepared: P | null = await prepare(parsed.data, ctx, check);
      return next({ ctx: { prepared } });
    })
    .use(({ ctx, next }) =>
      inProtected(ctx, (tx, user) => next({ ctx: insideOnly(tx, user) })),
    )
    .use(({ ctx, next }) => {
      if (!admitted.has(ctx.user.role)) throw forbidden();
      return next();
    })
    .input(input);
};
