import { updateProfileSchema } from "@/server/contracts/auth";
import { handleApiError, ok, parseJsonBody } from "@/server/contracts/http";
import { assertOriginForCookieWrite, requireUser } from "@/server/services/auth";
import { getProfile, updateProfile } from "@/server/services/profile";

export async function GET(request: Request) {
  try {
    const user = await requireUser(request);
    const profile = await getProfile(user.userId);
    return ok(profile);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PUT(request: Request) {
  try {
    const user = await requireUser(request);
    assertOriginForCookieWrite(request, user.authKind);
    const body = await parseJsonBody(request, updateProfileSchema);
    const updated = await updateProfile(user.userId, body);
    return ok(updated);
  } catch (err) {
    return handleApiError(err);
  }
}
