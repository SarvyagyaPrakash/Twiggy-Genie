import { loginSchema } from "@/server/contracts/auth";
import { handleApiError, ok, parseJsonBody } from "@/server/contracts/http";
import { getSessionCookieOptions, loginUser, SESSION_COOKIE_NAME } from "@/server/services/auth";

export async function POST(request: Request) {
  try {
    const body = await parseJsonBody(request, loginSchema);
    const ip =
      request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
      request.headers.get("x-real-ip") ??
      "";
    const result = await loginUser({ ...body, ip });

    const response = ok({
      user: {
        id: result.userId,
        email: result.email,
      },
    });
    response.cookies.set(
      SESSION_COOKIE_NAME,
      result.sessionToken,
      getSessionCookieOptions(result.expiresAt)
    );
    return response;
  } catch (err) {
    return handleApiError(err);
  }
}
