import { createMcpHandler, withMcpAuth } from "mcp-handler";
import { verifyMcpToken } from "@/server/mcp/auth";

export const runtime = "nodejs";
export const maxDuration = 30;

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers":
    "Authorization, Content-Type, Accept, Mcp-Protocol-Version, Mcp-Session-Id, Last-Event-ID",
  "Access-Control-Expose-Headers": "WWW-Authenticate, Mcp-Session-Id",
  "Access-Control-Max-Age": "86400",
};

function withCors(response: Response): Response {
  const headers = new Headers(response.headers);
  for (const [key, value] of Object.entries(CORS_HEADERS)) {
    headers.set(key, value);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

const mcpHandler = createMcpHandler(
  () => {
    // STEP 1 registers zero tools; tools are added in STEPS 4-6.
  },
  {
    serverInfo: {
      name: "twiggy-genie",
      version: "0.1.0",
    },
    capabilities: {
      tools: {},
    },
  }
);

const authedHandler = withMcpAuth(mcpHandler, verifyMcpToken, {
  required: true,
});

async function handleAuthed(req: Request): Promise<Response> {
  return withCors(await authedHandler(req));
}

export async function GET(req: Request): Promise<Response> {
  return handleAuthed(req);
}

export async function POST(req: Request): Promise<Response> {
  return handleAuthed(req);
}

export async function DELETE(req: Request): Promise<Response> {
  return withCors(
    await authedHandler(
      new Request(req.url, {
        method: "DELETE",
        headers: req.headers,
      })
    ).then((res) =>
      res.status === 401
        ? res
        : new Response(JSON.stringify({ error: "method_not_allowed" }), {
            status: 405,
            headers: {
              "Content-Type": "application/json",
              Allow: "GET, POST, OPTIONS",
            },
          })
    )
  );
}

export async function OPTIONS(): Promise<Response> {
  return new Response(null, {
    status: 204,
    headers: CORS_HEADERS,
  });
}
