// What every tool is made of: the shape of a tool, the few pieces of JSON Schema the tools describe
// themselves with, and small helpers for the words of an answer. council.ts and congress.ts build on these.
import type { ActionCtx } from "../_generated/server";
import type { Called, Json, Listing } from "./protocol";

/**
 * A tool: what a client is told about it, and the function that answers. `run` is only called with
 * arguments that already fit `inputSchema` (protocol.ts checks them). `site` is the site's own address.
 */
export type Tool = Listing & { run: (ctx: ActionCtx, args: any, site: string) => Promise<Called> };

// ---- Shapes, in JSON Schema ----

export const text = (description: string, rules: Json = {}) => ({ type: "string", description, ...rules });
export const textOrNull = (description: string) => ({ type: ["string", "null"], description });
export const whole = (description: string, rules: Json = {}) => ({ type: "integer", description, ...rules });
export const yesNo = (description: string) => ({ type: "boolean", description });
export const list = (items: Json, description: string) => ({ type: "array", description, items });
export const shape = (properties: Record<string, Json>, description?: string) => ({
  type: "object",
  ...(description ? { description } : {}),
  properties,
  required: Object.keys(properties),
});
export const orNull = (schema: Json & { type: string }) => ({ ...schema, type: [schema.type, "null"] });
/** What a tool takes. Anything not listed is refused, so a model learns the argument does not exist. */
export const takes = (properties: Record<string, Json>, required: string[] = []) => ({ type: "object", properties, required, additionalProperties: false });

// ---- Words ----

/** "1 aye", "5 noes". */
export const some = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
/** Lines that are only said when something is so. */
export const when = (so: boolean, ...lines: string[]) => (so ? lines : []);

/** A clerk's title can run to a thousand letters. It is only ever cut, at the end of a word, and marked as cut. */
export function cut(title: string, longest: number): string {
  const whole = title.replace(/\s+/g, " ").trim();
  return whole.length <= longest ? whole : `${whole.slice(0, longest).replace(/\s+\S*$/, "")}…`;
}
