// A procedure's input and output as JSON Schema, from zod's own `z.toJSONSchema`: what the
// snapshot (wire.test.ts) holds of every procedure, and what the shapes kept beside each
// build's calls (answers.test.ts) are read from.
import type { AnyProcedure } from "@trpc/server";
import { z } from "zod";

import { appRouter } from "../../src/router";

// A Date travels as superjson's own type, which JSON Schema has no word for: it is named, so
// a field that turns from a date into a string still changes the snapshot.
// Draft 2020-12 throughout, so the `$schema` each root would repeat is left out.
export function schemaOf(schema: z.ZodType, io: "input" | "output") {
  const { $schema: _draft, ...json } = z.toJSONSchema(schema, {
    io,
    unrepresentable: "any",
    override: (ctx) => {
      if (ctx.zodSchema._zod.def.type === "date") ctx.jsonSchema["x-type"] = "date";
    },
  });
  return json;
}

export const procedures = appRouter._def.procedures as unknown as Record<
  string,
  AnyProcedure
>;

export function procedureSchemas(path: string) {
  const def = procedures[path]!._def as unknown as {
    type: string;
    inputs: z.ZodType[];
    output?: z.ZodType;
  };
  return {
    type: def.type,
    input: def.inputs.map((s) => schemaOf(s, "input")),
    output: def.output === undefined ? null : schemaOf(def.output, "output"),
  };
}
