import type { ServerContext } from "@modelcontextprotocol/server";
import { AppError } from "@/server/contracts/errors";
import { getDb } from "@/server/db/client";
import { mcpCallLog } from "@/server/db/schema";
import { toolErr, toolOk, type McpErrorResult, type McpSuccessResult } from "@/server/mcp/result";

export interface McpCallLogEntry {
  userId: string;
  tool: string;
  client: string;
  ok: boolean;
  errorCode: string | null;
  durationMs: number;
}

export interface WrapToolDeps {
  writeLog?: (entry: McpCallLogEntry) => Promise<void>;
  logLine?: (line: string) => void;
}

export function extractMcpUserId(ctx: Pick<ServerContext, "http">): string {
  const authInfo = ctx.http?.authInfo;
  const extraUserId = authInfo?.extra?.userId;
  if (typeof extraUserId === "string" && extraUserId.length > 0) {
    return extraUserId;
  }
  if (typeof authInfo?.clientId === "string" && authInfo.clientId.length > 0) {
    return authInfo.clientId;
  }
  throw new AppError(401, "UNAUTHORIZED", "Missing authenticated user on MCP request.");
}

export function extractMcpClient(ctx: Pick<ServerContext, "http">): string {
  const client = ctx.http?.authInfo?.extra?.client;
  return typeof client === "string" && client.length > 0 ? client : "external";
}

export async function insertMcpCallLog(entry: McpCallLogEntry): Promise<void> {
  const db = getDb();
  await db.insert(mcpCallLog).values({
    userId: entry.userId,
    tool: entry.tool,
    client: entry.client,
    ok: entry.ok,
    errorCode: entry.errorCode,
    durationMs: entry.durationMs,
  });
}

export function wrapMcpTool<TInput, TResult extends Record<string, unknown>>(
  tool: string,
  handler: (args: TInput, userId: string) => Promise<TResult>,
  deps?: WrapToolDeps
) {
  const writeLog = deps?.writeLog ?? insertMcpCallLog;
  const logLine = deps?.logLine ?? ((line: string) => console.log(line));

  return async (
    args: TInput,
    ctx: ServerContext
  ): Promise<McpSuccessResult<TResult> | McpErrorResult> => {
    const start = performance.now();
    let userId = "anonymous";
    let client = "external";
    let ok = false;
    let errorCode: string | null = null;

    try {
      userId = extractMcpUserId(ctx);
      client = extractMcpClient(ctx);
      const data = await handler(args, userId);
      ok = true;
      return toolOk(data);
    } catch (err) {
      const errorRes = toolErr(err);
      errorCode = errorRes.structuredContent.code;
      return errorRes;
    } finally {
      const durationMs = Math.max(0, Math.round(performance.now() - start));
      logLine(
        JSON.stringify({
          event: "mcp_tool_call",
          tool,
          client,
          user_id: userId,
          ok,
          error_code: errorCode,
          duration_ms: durationMs,
        })
      );
      if (userId !== "anonymous") {
        // Fire and forget: call logging must never fail the tool response.
        void Promise.resolve(writeLog({ userId, tool, client, ok, errorCode, durationMs })).catch(
          () => {}
        );
      }
    }
  };
}
