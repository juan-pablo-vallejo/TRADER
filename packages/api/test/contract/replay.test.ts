// Every kept build's calls (kept-builds.ts), replayed in a company that holds none of what
// they name. A build is used for weeks, so this server must still understand each call:
// none may be refused as malformed (BAD_REQUEST) or fail (INTERNAL_SERVER_ERROR), and every
// sync record must be answered, none as `invalid_record`: a push stops at a record it cannot
// read without answering it, which would leave a phone's outbox unsent for good. Refusals of
// the data itself (unknown ids, a gate) are fine here: they say the call was understood. That
// each one also works, in a company that holds the data, is accepted.test.ts.
// The input is decoded and sent again by the test client, unbatched: a change to
// superjson's format or tRPC's batch wrapper is not caught here.
import { readFileSync } from "node:fs";

import superjson from "superjson";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { appRouter } from "../../src/router";
import { PHONE_PROCEDURES } from "../../src/contract";
import { appDb, http, member, ownerDb, world, type World } from "../helpers";
import { builds, type Recorded } from "./kept-builds";

const owner = ownerDb();
const app = appDb();
let w: World;
let admin: Awaited<ReturnType<typeof member>>;
beforeAll(async () => {
  w = await world(owner);
  // An admin may make every call the phone makes; a worker's are a subset.
  admin = await member(owner, w, "a", "admin", { label: "replay" });
});
afterAll(async () => {
  await w.cleanup();
  await app.$client.end();
  await owner.$client.end();
});

// What a replayed call came back as: its error code, or each sync record's result.
async function replay(call: Recorded) {
  const answer = await http(
    app,
    admin.who,
    [
      {
        path: call.path,
        input: superjson.deserialize(call.input),
        mutation: call.type === "mutation",
      },
    ],
    { router: appRouter },
  );
  const r = answer.results[0]!;
  const records = (
    r.result?.data.json as { results?: { result: string; code?: string }[] }
  )?.results;
  return {
    path: call.path,
    code: r.error?.json.data.code ?? null,
    invalid: (records ?? []).filter((x) => x.code === "invalid_record").length,
    unanswered:
      call.path === "sync.push"
        ? ((call.input.json as { records?: unknown[] }).records?.length ?? 0) -
          (records ?? []).length
        : 0,
  };
}

describe("every kept build's calls", () => {
  it("keeps at least one build, each calling only the phone's procedures", () => {
    const all = builds(readFileSync);
    expect(all.length).toBeGreaterThan(0);
    for (const b of all) {
      for (const c of b.calls) {
        expect([
          b.dir,
          c.path,
          (PHONE_PROCEDURES as readonly string[]).includes(c.path),
        ]).toEqual([b.dir, c.path, true]);
      }
    }
  });

  it("is understood by this server: no BAD_REQUEST or 500, every record answered", async () => {
    for (const b of builds(readFileSync)) {
      for (const c of b.calls) {
        const r = await replay(c);
        expect({
          build: b.dir,
          ...r,
          code:
            r.code === "BAD_REQUEST" || r.code === "INTERNAL_SERVER_ERROR"
              ? r.code
              : "understood",
        }).toEqual({
          build: b.dir,
          path: c.path,
          code: "understood",
          invalid: 0,
          unanswered: 0,
        });
      }
    }
  });
});
