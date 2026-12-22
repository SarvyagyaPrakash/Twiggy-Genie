import { AppError } from "@/server/contracts/errors";
import { handleApiError, ok } from "@/server/contracts/http";
import { previewOrderSchema } from "@/server/contracts/orders";
import { assertOriginForCookieWrite, requireUser } from "@/server/services/auth";
import { previewOrder } from "@/server/services/orders";

export async function POST(request: Request) {
  try {
    const user = await requireUser(request);
    assertOriginForCookieWrite(request, user.authKind);

    const text = await request.text();
    let raw: unknown = undefined;
    if (text.trim().length > 0) {
      try {
        raw = JSON.parse(text);
      } catch {
        throw new AppError(400, "INVALID_JSON", "Request body must be valid JSON.");
      }
    }

    const body = previewOrderSchema.parse(raw);
    const result = await previewOrder(user.userId, body);
    return ok(result);
  } catch (err) {
    return handleApiError(err);
  }
}
