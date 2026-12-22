import type { StandardSchemaWithJSON } from "@modelcontextprotocol/server";
import type { z } from "zod";

/**
 * Wrap a canonical Zod object schema so tools/list publishes only canonical
 * fields while tools/call maps aliased field names and strips unknown extras.
 */
export function withAliases<TSchema extends z.ZodType>(
  canonicalSchema: TSchema,
  aliases: Record<string, string>
): StandardSchemaWithJSON<z.input<TSchema>, z.output<TSchema>> {
  const std = canonicalSchema["~standard"];
  return {
    "~standard": {
      version: 1,
      vendor: std.vendor,
      jsonSchema: std.jsonSchema,
      validate(value: unknown) {
        if (value && typeof value === "object" && !Array.isArray(value)) {
          const raw = value as Record<string, unknown>;
          const normalized: Record<string, unknown> = { ...raw };
          for (const [alias, canonical] of Object.entries(aliases)) {
            if (normalized[canonical] === undefined && raw[alias] !== undefined) {
              normalized[canonical] = raw[alias];
            }
          }
          return std.validate(normalized);
        }
        return std.validate(value);
      },
    },
  };
}
