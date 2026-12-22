import type { ServerContext } from "@modelcontextprotocol/server";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { AppError } from "@/server/contracts/errors";
import { withAliases } from "@/server/mcp/aliases";
import { toToolErrorPayload } from "@/server/mcp/errors";
import { toolErr, toolOk } from "@/server/mcp/result";
import { extractMcpUserId, wrapMcpTool, type McpCallLogEntry } from "@/server/mcp/wrap";

function makeCtx(userId?: string): ServerContext {
  return {
    http: userId
      ? {
          authInfo: {
            token: "secret-should-never-be-logged",
            clientId: userId,
            scopes: [],
            extra: { userId },
          },
        }
      : {},
  } as unknown as ServerContext;
}

describe("MCP shared plumbing", () => {
  it("formats success results with structuredContent and compact JSON text", () => {
    const res = toolOk({ restaurant_id: "R001", count: 2 });
    expect(res.structuredContent).toEqual({ restaurant_id: "R001", count: 2 });
    expect(res.content).toEqual([{ type: "text", text: '{"restaurant_id":"R001","count":2}' }]);
  });

  it("maps AppError codes into AI-readable error payloads with how_to_fix", () => {
    const err = new AppError(422, "ALLERGEN_CONFLICT", "Contains peanuts.", {
      allergens: ["peanut"],
      alternatives: [{ dish_id: "D0001" }],
    });
    const out = toolErr(err);
    expect(out.isError).toBe(true);
    expect(out.structuredContent.code).toBe("ALLERGEN_CONFLICT");
    expect(out.structuredContent.details).toEqual({
      allergens: ["peanut"],
      alternatives: [{ dish_id: "D0001" }],
    });
    expect(out.structuredContent.how_to_fix.length).toBeGreaterThan(10);
    expect(JSON.parse(out.content[0]!.text)).toEqual(out.structuredContent);
  });

  it("maps unknown errors to INTERNAL_ERROR without leaking stack traces or SQL", () => {
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const out = toToolErrorPayload(
      new Error('SELECT * FROM users WHERE password_hash = "abc" at /secret/path.ts:42')
    );
    expect(out.code).toBe("INTERNAL_ERROR");
    expect(out.payload.message).toBe("An unexpected internal error occurred.");
    expect(JSON.stringify(out.payload)).not.toContain("SELECT");
    expect(JSON.stringify(out.payload)).not.toContain("password_hash");
    expect(JSON.stringify(out.payload)).not.toContain("/secret/path.ts");
    errSpy.mockRestore();
  });

  it("normalizes sloppy aliases without polluting the published JSON schema", async () => {
    const schema = withAliases(
      z.object({
        dish_id: z.string().describe("Dish identifier"),
        quantity: z.number().int().min(1).default(1).describe("Quantity"),
      }),
      { dishId: "dish_id", qty: "quantity" }
    );

    const jsonSchema = schema["~standard"].jsonSchema.input({
      target: "draft-2020-12",
    }) as { properties?: Record<string, unknown> };
    expect(Object.keys(jsonSchema.properties ?? {}).sort()).toEqual(["dish_id", "quantity"]);
    expect(jsonSchema.properties).not.toHaveProperty("dishId");
    expect(jsonSchema.properties).not.toHaveProperty("qty");

    const aliased = await schema["~standard"].validate({
      dishId: "D0001",
      qty: 3,
      extraUnknownField: "ignore me",
    });
    expect(aliased.issues).toBeUndefined();
    if (!aliased.issues) {
      expect(aliased.value).toEqual({ dish_id: "D0001", quantity: 3 });
    }

    const canonicalWins = await schema["~standard"].validate({
      dish_id: "D0002",
      dishId: "D0001",
      quantity: 2,
      qty: 9,
    });
    expect(canonicalWins.issues).toBeUndefined();
    if (!canonicalWins.issues) {
      expect(canonicalWins.value).toEqual({ dish_id: "D0002", quantity: 2 });
    }
  });

  it("wrapMcpTool runs handler, logs metadata without args or secrets, and survives logger failures", async () => {
    const entries: McpCallLogEntry[] = [];
    const lines: string[] = [];

    const wrapped = wrapMcpTool(
      "get_menu",
      async (args: { restaurant_id: string; secret_arg?: string }, userId) => ({
        userId,
        restaurant_id: args.restaurant_id,
      }),
      {
        writeLog: async (entry) => {
          entries.push(entry);
          throw new Error("DB log table temporarily unavailable");
        },
        logLine: (line) => lines.push(line),
      }
    );

    const res = await wrapped(
      { restaurant_id: "R001", secret_arg: "super-private-arg" },
      makeCtx("user-123")
    );
    expect(res).toEqual({
      content: [{ type: "text", text: '{"userId":"user-123","restaurant_id":"R001"}' }],
      structuredContent: { userId: "user-123", restaurant_id: "R001" },
    });
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      userId: "user-123",
      tool: "get_menu",
      ok: true,
      errorCode: null,
    });
    expect(lines).toHaveLength(1);
    expect(lines[0]).not.toContain("super-private-arg");
    expect(lines[0]).not.toContain("secret-should-never-be-logged");
    expect(JSON.parse(lines[0]!)).toMatchObject({
      event: "mcp_tool_call",
      tool: "get_menu",
      user_id: "user-123",
      ok: true,
      error_code: null,
    });
  });

  it("wrapMcpTool records AppError code and rejects missing authInfo", async () => {
    const entries: McpCallLogEntry[] = [];
    const lines: string[] = [];

    const wrapped = wrapMcpTool(
      "add_to_cart",
      async () => {
        throw new AppError(422, "DIET_CONFLICT", "Not Jain friendly.");
      },
      {
        writeLog: async (entry) => {
          entries.push(entry);
        },
        logLine: (line) => lines.push(line),
      }
    );

    const blocked = await wrapped({}, makeCtx("user-456"));
    expect(blocked.isError).toBe(true);
    expect(blocked.structuredContent.code).toBe("DIET_CONFLICT");
    expect(entries[0]).toMatchObject({
      userId: "user-456",
      tool: "add_to_cart",
      ok: false,
      errorCode: "DIET_CONFLICT",
    });

    const unauth = await wrapped({}, makeCtx(undefined));
    expect(unauth.isError).toBe(true);
    expect(unauth.structuredContent.code).toBe("UNAUTHORIZED");
    expect(() => extractMcpUserId(makeCtx(undefined))).toThrow(AppError);
  });
});
