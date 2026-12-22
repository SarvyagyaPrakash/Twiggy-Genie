import { z } from "zod";
import { AppError } from "@/server/contracts/errors";
import { handleApiError, ok } from "@/server/contracts/http";
import { assertOriginForCookieWrite, requireSessionUser } from "@/server/services/auth";
import { revokeMcpToken } from "@/server/services/tokens";

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireSessionUser(request);
    assertOriginForCookieWrite(request, user.authKind);
    const { id } = await context.params;
    const parsed = z.string().uuid().safeParse(id);
    if (!parsed.success) {
      throw new AppError(404, "TOKEN_NOT_FOUND", "Token not found.");
    }
    const revoked = await revokeMcpToken(user.userId, parsed.data);
    return ok(revoked);
  } catch (err) {
    return handleApiError(err);
  }
}
