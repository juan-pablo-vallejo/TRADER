// The phone's tables, made as the store opens (device.ts). These statements only ever add: a
// later build that needs a new column adds it the same way and reads an old row without it,
// so no row an older build captured is lost; and an older build put back over this one reads
// the columns it knows. The two calls are expo-sqlite's own; a test gives them Node's SQLite.
export type Opened = {
  execSync(sql: string): void;
  getAllSync<T>(sql: string): T[];
};

export function makeTables(db: Opened): void {
  db.execSync(`
    create table if not exists outbox (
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
    create index if not exists outbox_owner_standing on outbox (owner_id, standing, id);
    create table if not exists kv (key text primary key not null, value text not null);
  `);
  // SQLite has no "add column if not exists": the columns there are read first. Null on every
  // row an older build wrote.
  const columns = db.getAllSync<{ name: string }>("pragma table_info(outbox)");
  if (!columns.some((column) => column.name === "refused_at")) {
    db.execSync("alter table outbox add column refused_at integer");
  }
}
