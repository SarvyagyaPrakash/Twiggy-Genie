import { signupSchema } from "@/server/contracts/auth";
import { handleApiError, ok, parseJsonBody } from "@/server/contracts/http";
import { getSessionCookieOptions, SESSION_COOKIE_NAME, signupUser } from "@/server/services/auth";

export async function POST(request: Request) {
  try {
    const body = await parseJsonBody(request, signupSchema);
    const result = await signupUser(body);

    const response = ok(
      {
        user: result.user,
        profile: {
          user_id: result.profile.userId,
          name: result.profile.name,
          city: result.profile.city,
          address_line: result.profile.addressLine,
          lat: result.profile.lat,
          lng: result.profile.lng,
          diet: result.profile.diet,
          allergens: result.profile.allergens,
          default_budget: result.profile.defaultBudget,
        },
      },
      201
    );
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
