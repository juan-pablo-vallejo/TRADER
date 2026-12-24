// What every kept build reads. builds/<date>-<commit>/answers.json is the shape of each
// answer that build was made for: the output, at its commit, of every procedure it calls.
// The phone is not rebuilt when the server changes, so an answer may only gain ("The phone's
// contract", docs/ARCHITECTURE.md): a new field passes, and so does a new value where every
// kept build copes with one (COPES). Anything taken away, renamed, retyped or no longer
// always there fails, named by its procedure and field.
// `vitest -u` accepts a change to wire.json and cannot accept one here: a kept file is read
// and compared, never written. Only a build that has none yet gets one, on the first run
// after its calls are recorded, and never in CI.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";
import { z } from "zod";

import { BUILDS, builds } from "./kept-builds";
import { procedures, procedureSchemas, schemaOf } from "./schemas";

type Schema = {
  type?: string | string[];
  properties?: Record<string, Schema>;
  required?: string[];
  items?: Schema | false;
  prefixItems?: Schema[];
  anyOf?: Schema[];
  oneOf?: Schema[];
  enum?: unknown[];
  const?: unknown;
  format?: string;
  pattern?: string;
  [bound: string]: unknown;
};

// The words `differences` reads. A kept answer that uses another is reported, so nothing
// about it can change unseen.
const LEAST = ["minimum", "exclusiveMinimum", "minItems", "minLength"];
const MOST = ["maximum", "exclusiveMaximum", "maxItems", "maxLength"];
const WORDS = new Set([
  ...["type", "properties", "required", "items", "prefixItems", "anyOf", "oneOf"],
  ...["enum", "const", "format", "pattern", "x-type", "additionalProperties"],
  ...LEAST,
  ...MOST,
]);

// Where a value a kept build has never heard of does it no harm, as its own source reads
// it. Read there again for each build added; anywhere else a new value is a difference.
const COPES: { at: RegExp; value: RegExp }[] = [
  // `refusalOf` (the phone's sync/crew.ts) says a refusal it does not know as "did not go
  // through", for a shift and for each day of a new one. No build reads a refusal's issues.
  { at: /^shift\.\w+(\(planned\)\.days\[\])?$/, value: /^result "rejected"/ },
  { at: /^shift\..*\.issues\[\]$/, value: /^code / },
  // Anything but `updated` is a location not saved (Crew), and anything but `ticket` the
  // demo's door staying shut (phone-sign-in.tsx).
  { at: /^(job\.setLocation|demo\.signIn)$/, value: /^result "(rejected|refused)"/ },
];
const copes = (at: string, value: string) =>
  COPES.some((c) => c.at.test(at) && c.value.test(value));

const OBJECT = "an object";
type Kind = { name: string; as: string; schema: Schema };

const valuesOf = (s: Schema | undefined): unknown[] =>
  s === undefined ? [] : "const" in s ? [s.const] : (s.enum ?? []);

// What an answer may be at one place, one entry for each kind of it: an object told apart by
// its `result` and `code`, a list, `null`, each value of an enum, or a plain type.
function kinds(s: Schema): Kind[] {
  const branches = s.anyOf ?? s.oneOf;
  if (branches !== undefined) return branches.flatMap(kinds);
  if (Array.isArray(s.type)) return s.type.flatMap((type) => kinds({ ...s, type }));
  const values = valuesOf(s);
  if (values.length > 0) {
    return values.map((v) => ({ name: JSON.stringify(v), as: "", schema: s }));
  }
  if (s.type === "object") {
    let named: Kind[] = [{ name: "", as: "", schema: s }];
    for (const word of ["result", "code"]) {
      const each = valuesOf(s.properties?.[word]);
      if (each.length === 0) continue;
      named = named.flatMap((k) =>
        each.map((v) => ({
          name: `${k.name === "" ? "" : `${k.name}, `}${word} ${JSON.stringify(v)}`,
          as: `${k.as === "" ? "" : `${k.as} `}${String(v)}`,
          schema: s,
        })),
      );
    }
    return named.map((k) => (k.name === "" ? { ...k, name: OBJECT } : k));
  }
  const plain = [s["x-type"] ?? s.type ?? "anything", s.format];
  return [{ name: plain.filter(Boolean).join(" "), as: "", schema: s }];
}

// What a build made for `kept` would find changed in `now`, in words, one line each.
function differences(kept: Schema, now: Schema, at: string): string[] {
  const before = kinds(kept);
  const after = kinds(now);
  // An object that came with no `result` and now has one is still that object.
  const plain = before.filter((k) => k.name === OBJECT);
  const knownAs = (k: Kind) => {
    const same = before.filter((b) => b.name === k.name);
    return same.length > 0 || k.schema.type !== "object" ? same : plain;
  };
  const known = after.filter((k) => knownAs(k).length > 0);
  const fresh = after.filter((k) => knownAs(k).length === 0 && !copes(at, k.name));
  // A `null` no longer sent is an answer that says more, as a field now always there does.
  const gone = before.filter(
    (b) => b.name !== "null" && !known.some((k) => knownAs(k).includes(b)),
  );
  const names = (some: Kind[]) => [...new Set(some.map((k) => k.name))].join(" or ");
  const out: string[] = [];
  if (fresh.length > 0) out.push(`${at}: may now be ${names(fresh)}`);
  if (gone.length > 0) out.push(`${at}: is never ${names(gone)} any more`);
  for (const k of known) {
    // Two kinds of one name: what is sent now has to be one of them.
    const each = knownAs(k).map((b) => within(b, k, at));
    out.push(...each.reduce((a, b) => (b.length < a.length ? b : a)));
  }
  return [...new Set(out)];
}

// The same, inside one kind: its bounds, its fields, its list.
function within(b: Kind, k: Kind, at: string): string[] {
  const [kept, now] = [b.schema, k.schema];
  const out: string[] = [];
  const bound = (word: string, holds: (is: number, was: number) => boolean) => {
    const [was, is] = [kept[word] as number | undefined, now[word] as number | undefined];
    if (was === undefined || (is !== undefined && holds(is, was))) return;
    out.push(`${at}: its ${word} was ${was} and is ${is ?? "gone"}`);
  };
  for (const word of LEAST) bound(word, (is, was) => is >= was);
  for (const word of MOST) bound(word, (is, was) => is <= was);
  if (kept.format === undefined && kept.pattern !== now.pattern) {
    out.push(`${at}: its pattern was ${kept.pattern} and is ${now.pattern}`);
  }
  for (const word of Object.keys(kept)) {
    if (WORDS.has(word) && !(word === "additionalProperties" && kept[word] !== false)) {
      continue;
    }
    out.push(`${at}: this test does not read "${word}", so it cannot tell`);
  }

  const inside = b.as === "" ? at : `${at}(${b.as})`;
  for (const [field, schema] of Object.entries(kept.properties ?? {})) {
    const here = `${inside}.${field}`;
    const sent = now.properties?.[field];
    if (sent === undefined) {
      out.push(`${here}: is no longer sent`);
      continue;
    }
    if (kept.required?.includes(field) && !now.required?.includes(field)) {
      out.push(`${here}: may now be missing`);
    }
    // Told apart by its value already.
    const tells = b.as !== "" && ["result", "code"].includes(field);
    if (tells && valuesOf(schema).length > 0) continue;
    out.push(...differences(schema, sent, here));
  }
  if (kept.items) out.push(...differences(kept.items, now.items || {}, `${at}[]`));
  for (const [i, item] of (kept.prefixItems ?? []).entries()) {
    out.push(...differences(item, now.prefixItems?.[i] ?? {}, `${at}[${i}]`));
  }
  return out;
}

describe("the comparison", () => {
  const id = z.uuid();
  const shift = z.strictObject({ id, day: z.string(), note: z.string().nullable() });
  const saved = z.strictObject({ result: z.enum(["saved", "duplicate"]), shift });
  const refused = z.strictObject({
    result: z.literal("rejected"),
    code: z.literal("late"),
  });
  const found = (kept: z.ZodType, now: z.ZodType, at = "x") =>
    differences(
      schemaOf(kept, "output") as Schema,
      schemaOf(now, "output") as Schema,
      at,
    );

  it("passes what an installed phone cannot notice", () => {
    for (const [kept, now] of [
      [shift, shift],
      // A field it never looks at, a `null` that no longer comes, a field now always sent.
      [shift, shift.extend({ colour: z.string(), size: z.number().optional() })],
      [shift, shift.extend({ note: z.string() })],
      [shift.partial(), shift],
      // An answer that starts to say its result.
      [shift, shift.extend({ result: z.literal("read") })],
      [z.union([saved, refused]), z.union([refused, saved.extend({ at: z.date() })])],
      [z.number().min(0), z.number().min(1)],
    ] as const) {
      expect(found(kept, now)).toEqual([]);
    }
  });

  it("names everything else by its place", () => {
    const list = z.array(shift);
    // A refusal whose code is any word, as `sync.push` answers.
    const open = refused.extend({ code: z.string() });
    const cases: [z.ZodType, z.ZodType, string[]][] = [
      [list, z.array(shift.omit({ day: true })), ["x[].day: is no longer sent"]],
      [list, z.array(shift.partial({ day: true })), ["x[].day: may now be missing"]],
      [shift, shift.extend({ day: z.string().nullable() }), ["x.day: may now be null"]],
      [
        shift,
        shift.extend({ day: z.date() }),
        ["x.day: may now be date", "x.day: is never string any more"],
      ],
      [
        shift,
        shift.extend({ id: z.string() }),
        ["x.id: may now be string", "x.id: is never string uuid any more"],
      ],
      [z.enum(["paid"]), z.enum(["paid", "late"]), ['x: may now be "late"']],
      [z.enum(["paid", "late"]), z.enum(["paid"]), ['x: is never "late" any more']],
      [z.number().min(0), z.number(), ["x: its minimum was 0 and is gone"]],
      [z.int().max(9), z.int().max(10), ["x: its maximum was 9 and is 10"]],
      [
        saved,
        z.union([saved, refused]),
        ['x: may now be result "rejected", code "late"'],
      ],
      [
        z.union([saved, refused]),
        z.union([saved.extend({ shift: shift.omit({ note: true }) }), refused]),
        [
          "x(saved).shift.note: is no longer sent",
          "x(duplicate).shift.note: is no longer sent",
        ],
      ],
      // The two words an answer is told apart by are read by the phone as any other is.
      [
        refused,
        refused.partial(),
        [
          "x(rejected late).result: may now be missing",
          "x(rejected late).code: may now be missing",
        ],
      ],
      [open, open.partial({ code: true }), ["x(rejected).code: may now be missing"]],
      [open, open.omit({ code: true }), ["x(rejected).code: is no longer sent"]],
      [
        open,
        open.extend({ code: z.number() }),
        [
          "x(rejected).code: may now be number",
          "x(rejected).code: is never string any more",
        ],
      ],
      [
        z.record(z.string(), shift),
        z.record(z.string(), shift),
        [
          'x: this test does not read "propertyNames", so it cannot tell',
          'x: this test does not read "additionalProperties", so it cannot tell',
        ],
      ],
    ];
    for (const [kept, now, said] of cases) expect(found(kept, now)).toEqual(said);
  });

  it("passes a new refusal only where every kept build has words for it", () => {
    const now = z.union([saved, refused]);
    expect(found(saved, now, "shift.update")).toEqual([]);
    expect(found(saved, now, "job.setLocation")).toEqual([]);
    expect(found(saved, now, "invoice.recordPayment")).toEqual([
      'invoice.recordPayment: may now be result "rejected", code "late"',
    ]);
  });
});

const every = builds(readFileSync).map((b) => [b.dir, b.calls] as const);
describe.each(every)("the answers build %s reads", (dir, calls) => {
  const paths = [...new Set(calls.map((c) => c.path))].sort();
  const file = join(BUILDS, dir, "answers.json");

  it("have only gained since it was made", async () => {
    if (!existsSync(file)) {
      const answers = Object.fromEntries(
        paths.map((p) => [p, procedureSchemas(p).output]),
      );
      await expect(`${JSON.stringify(answers, null, 2)}\n`).toMatchFileSnapshot(file);
      return;
    }
    const kept = JSON.parse(readFileSync(file, "utf8")) as Record<string, Schema>;
    expect(Object.keys(kept), `${dir}: one answer for each procedure it calls`).toEqual(
      paths,
    );
    const changed = paths.flatMap((path) =>
      path in procedures
        ? differences(kept[path]!, (procedureSchemas(path).output ?? {}) as Schema, path)
        : [`${path}: is no longer a procedure`],
    );
    expect(changed, `${dir}: what this build would find changed`).toEqual([]);
  });
});
