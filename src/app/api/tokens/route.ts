import { handleApiError, ok, parseJsonBody } from "@/server/contracts/http";
import { createTokenSchema } from "@/server/contracts/tokens";
import { assertOriginForCookieWrite, requireSessionUser } from "@/server/services/auth";
import { createMcpToken, listMcpTokens } from "@/server/services/tokens";

export async function GET(request: Request) {
  try {
    const user = await requireSessionUser(request);
    const data = await listMcpTokens(user.userId);
    return ok(data);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireSessionUser(request);
    assertOriginForCookieWrite(request, user.authKind);
    const body = await parseJsonBody(request, createTokenSchema);
    const created = await createMcpToken(user.userId, body.label);
    return ok(created, 201);
  } catch (err) {
    return handleApiError(err);
  }
}
