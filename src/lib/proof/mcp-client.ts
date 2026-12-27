export interface EvalTokenProfile {
  diet: "veg" | "jain" | "eggetarian" | "nonveg";
  allergens: string[];
  city: string;
  budget?: number;
}

export interface McpToolErrorInfo {
  code: string;
  message: string;
  details?: Record<string, unknown>;
}

export interface McpCallResult<T = Record<string, unknown>> {
  ok: boolean;
  httpStatus: number;
  structured: T | null;
  error: McpToolErrorInfo | null;
  durationMs: number;
}

export type FetchLike = typeof fetch;

/** Show at most 6 prefix characters so bearer tokens never leak in traces or logs. */
export function maskBearerToken(token: string): string {
  const trimmed = token.trim();
  if (!trimmed) return "Bearer (empty)";
  const prefix = trimmed.slice(0, 6);
  return `Bearer ${prefix}…`;
}

interface JsonRpcResponsePayload {
  jsonrpc?: string;
  id?: number | string | null;
  result?: {
    isError?: boolean;
    structuredContent?: unknown;
    content?: Array<{ type?: string; text?: string }>;
  };
  error?: {
    code?: number;
    message?: string;
    data?: unknown;
  };
}

/** Parse either a plain JSON-RPC body or an SSE stream containing `data:` JSON lines. */
export function parseMcpResponseText(raw: string): JsonRpcResponsePayload {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new Error("Empty response from /mcp.");
  }

  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    const parsed = JSON.parse(trimmed) as JsonRpcResponsePayload | JsonRpcResponsePayload[];
    if (Array.isArray(parsed)) {
      const first = parsed[0];
      if (!first) throw new Error("Empty JSON-RPC array from /mcp.");
      return first;
    }
    return parsed;
  }

  // Split SSE events on blank lines and pick the last data frame carrying a JSON-RPC payload.
  const blocks = trimmed.split(/\r?\n\r?\n/);
  let lastPayload: JsonRpcResponsePayload | null = null;
  for (const block of blocks) {
    const dataLines = block
      .split(/\r?\n/)
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice(5).trim())
      .filter(Boolean);
    if (dataLines.length === 0) continue;
    const joined = dataLines.join("\n");
    try {
      const parsed = JSON.parse(joined) as JsonRpcResponsePayload;
      if (parsed && (parsed.result !== undefined || parsed.error !== undefined)) {
        lastPayload = parsed;
      }
    } catch {
      // Ignore keepalive or partial non-JSON data comments
    }
  }

  if (!lastPayload) {
    throw new Error("Could not parse JSON-RPC payload from SSE response.");
  }
  return lastPayload;
}

function extractBodyFromRpcResult(
  result: NonNullable<JsonRpcResponsePayload["result"]>
): Record<string, unknown> | null {
  if (result.structuredContent && typeof result.structuredContent === "object") {
    return result.structuredContent as Record<string, unknown>;
  }
  const textEntry = Array.isArray(result.content)
    ? result.content.find((c) => c?.type === "text" && typeof c.text === "string")
    : undefined;
  if (!textEntry?.text) return null;
  try {
    const parsed = JSON.parse(textEntry.text);
    return parsed && typeof parsed === "object"
      ? (parsed as Record<string, unknown>)
      : { message: textEntry.text };
  } catch {
    return { message: textEntry.text };
  }
}

export function mapRpcPayloadToResult<T = Record<string, unknown>>(
  payload: JsonRpcResponsePayload,
  httpStatus: number,
  durationMs: number
): McpCallResult<T> {
  if (payload.error) {
    return {
      ok: false,
      httpStatus,
      structured: null,
      error: {
        code: String(payload.error.code ?? "JSONRPC_ERROR"),
        message: payload.error.message ?? "JSON-RPC error from /mcp.",
      },
      durationMs,
    };
  }

  const res = payload.result;
  if (!res) {
    return {
      ok: false,
      httpStatus,
      structured: null,
      error: { code: "INVALID_RESPONSE", message: "Missing result in /mcp response." },
      durationMs,
    };
  }

  const body = extractBodyFromRpcResult(res);
  if (res.isError) {
    const code = typeof body?.code === "string" ? body.code : "TOOL_ERROR";
    const message =
      typeof body?.message === "string" ? body.message : "Tool call returned an error.";
    const details =
      body?.details && typeof body.details === "object"
        ? (body.details as Record<string, unknown>)
        : undefined;
    return {
      ok: false,
      httpStatus,
      structured: body as T | null,
      error: { code, message, ...(details ? { details } : {}) },
      durationMs,
    };
  }

  return {
    ok: true,
    httpStatus,
    structured: body as T | null,
    error: null,
    durationMs,
  };
}

let rpcSeq = 0;
function nextRpcId(): number {
  rpcSeq += 1;
  return rpcSeq;
}

async function sendRpc(
  mcpUrl: string,
  token: string,
  body: Record<string, unknown>,
  fetchFn: FetchLike
): Promise<{ httpStatus: number; payload: JsonRpcResponsePayload }> {
  const res = await fetchFn(mcpUrl, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
    },
    body: JSON.stringify(body),
  });

  const text = await res.text();
  if (!res.ok) {
    let errMsg = `HTTP ${res.status} from /mcp.`;
    let errCode = `HTTP_${res.status}`;
    try {
      const parsed = JSON.parse(text) as { error?: string; error_description?: string };
      if (parsed.error_description) errMsg = parsed.error_description;
      if (parsed.error) errCode = parsed.error.toUpperCase();
    } catch {
      // Keep plain HTTP message
    }
    return {
      httpStatus: res.status,
      payload: { error: { code: res.status, message: `${errCode}: ${errMsg}` } },
    };
  }

  return { httpStatus: res.status, payload: parseMcpResponseText(text) };
}

export async function mintEvalToken(
  profile: EvalTokenProfile,
  baseUrl = "",
  fetchFn: FetchLike = fetch
): Promise<string> {
  const url = `${baseUrl}/api/eval/token`;
  const res = await fetchFn(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(profile),
  });
  const json = (await res.json().catch(() => ({}))) as {
    token?: string;
    error?: { message?: string };
  };
  if (res.status === 429) {
    throw new Error("Rate limit reached (429). Wait a moment before running more tests.");
  }
  if (!res.ok || !json.token) {
    throw new Error(json.error?.message ?? `Failed to mint eval token (HTTP ${res.status}).`);
  }
  return json.token;
}

export async function callMcpTool<T = Record<string, unknown>>(
  token: string,
  toolName: string,
  args: Record<string, unknown> = {},
  options?: { baseUrl?: string; fetchFn?: FetchLike }
): Promise<McpCallResult<T>> {
  const fetchFn = options?.fetchFn ?? fetch;
  const mcpUrl = `${options?.baseUrl ?? ""}/mcp`;
  const t0 = performance.now();

  let { httpStatus, payload } = await sendRpc(
    mcpUrl,
    token,
    {
      jsonrpc: "2.0",
      id: nextRpcId(),
      method: "tools/call",
      params: { name: toolName, arguments: args },
    },
    fetchFn
  );

  // Fallback handshake only if a stateful proxy requires initialize before tools/call.
  if (
    payload.error &&
    typeof payload.error.message === "string" &&
    /initialize/i.test(payload.error.message)
  ) {
    await sendRpc(
      mcpUrl,
      token,
      {
        jsonrpc: "2.0",
        id: nextRpcId(),
        method: "initialize",
        params: {
          protocolVersion: "2024-11-05",
          capabilities: {},
          clientInfo: { name: "twiggy-proof-board", version: "1.0.0" },
        },
      },
      fetchFn
    );
    await fetchFn(mcpUrl, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }),
    }).catch(() => {});

    const retried = await sendRpc(
      mcpUrl,
      token,
      {
        jsonrpc: "2.0",
        id: nextRpcId(),
        method: "tools/call",
        params: { name: toolName, arguments: args },
      },
      fetchFn
    );
    httpStatus = retried.httpStatus;
    payload = retried.payload;
  }

  return mapRpcPayloadToResult<T>(payload, httpStatus, Math.round(performance.now() - t0));
}
