import type { McpToolErrorPayload } from "@/server/mcp/errors";
import { toToolErrorPayload } from "@/server/mcp/errors";

export interface McpSuccessResult<T extends Record<string, unknown>> {
  [key: string]: unknown;
  content: Array<{ type: "text"; text: string }>;
  structuredContent: T;
  isError?: false;
}

export interface McpErrorResult {
  [key: string]: unknown;
  isError: true;
  content: Array<{ type: "text"; text: string }>;
  structuredContent: McpToolErrorPayload;
}

export function toolOk<T extends Record<string, unknown>>(data: T): McpSuccessResult<T> {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(data) }],
    structuredContent: data,
  };
}

export function toolErr(err: unknown): McpErrorResult {
  const { payload } = toToolErrorPayload(err);
  return {
    isError: true as const,
    content: [{ type: "text" as const, text: JSON.stringify(payload) }],
    structuredContent: payload,
  };
}
