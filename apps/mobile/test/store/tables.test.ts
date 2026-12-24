// The phone's tables as the store opens (src/store/tables.ts), over what an older build left
// on the phone. Run on Node's own SQLite: the phone's file and driver are native.
import { DatabaseSync } from "node:sqlite";

import { describe, expect, it } from "vitest";

import { makeTables, type Opened } from "../../src/store/tables";

const open = (made = "") => {
  const db = new DatabaseSync(":memory:");
  db.exec(made);
  const calls: Opened = {
    execSync: (sql) => {
      db.exec(sql);
    },
    getAllSync: <T>(sql: string) => db.prepare(sql).all() as T[],
  };
  const columns = () =>
    calls
      .getAllSync<{ name: string; type: string; notnull: number }>(
        "pragma table_info(outbox)",
      )
      .map(
        (c) => `${c.name} ${c.type.toLowerCase()}${c.notnull === 1 ? " not null" : ""}`,
      );
  return { calls, columns };
};

// The outbox of a build that kept no time with a refusal, with one entry it was refused and
// one it has not sent.
const BEFORE = `
  create table outbox (
    id text primary key not null,
    owner_id text not null,
    kind text not null,
    schema_version integer not null,
    payload text not null,
    standing text not null,
    syncing_since integer,
    code text,
    flags text not null
  );
  insert into outbox values
    ('a', 'me', 'labor_event', 1, '{}', 'rejected', null, 'not_scheduled', '[]'),
    ('b', 'me', 'labor_event', 1, '{}', 'pending', null, null, '[]');
`;

describe("the phone's tables", () => {
  it("gain the time of a refusal over an older build's, and keep every entry in them", () => {
    const { calls } = open(BEFORE);
    makeTables(calls);
    const rows = () =>
      calls
        .getAllSync("select id, standing, code, refused_at from outbox order by id")
        .map((row) => ({ ...(row as object) }));
    expect(rows()).toEqual([
      { id: "a", standing: "rejected", code: "not_scheduled", refused_at: null },
      { id: "b", standing: "pending", code: null, refused_at: null },
    ]);
    // Opened again, as every launch does: the column is there, and so is what it holds.
    calls.execSync("update outbox set refused_at = 1794873600000 where id = 'a'");
    makeTables(calls);
    expect(rows()).toMatchObject([{ refused_at: 1794873600000 }, { refused_at: null }]);
  });

  it("are the same on a new phone as on one that updated", () => {
    const updated = open(BEFORE);
    makeTables(updated.calls);
    const fresh = open();
    makeTables(fresh.calls);
    makeTables(fresh.calls);
    expect(fresh.columns()).toContain("refused_at integer");
    expect(fresh.columns().sort()).toEqual(updated.columns().sort());
  });
});
