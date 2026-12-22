import { handleApiError, ok } from "@/server/contracts/http";
import {
  assertOriginForCookieWrite,
  logoutToken,
  requireUser,
  SESSION_COOKIE_NAME,
} from "@/server/services/auth";

export async function POST(request: Request) {
  try {
    const user = await requireUser(request);
    assertOriginForCookieWrite(request, user.authKind);
    await logoutToken(user.tokenId);

    const response = ok({ logged_out: true });
    response.cookies.delete(SESSION_COOKIE_NAME);
    return response;
  } catch (err) {
    return handleApiError(err);
  }
}
