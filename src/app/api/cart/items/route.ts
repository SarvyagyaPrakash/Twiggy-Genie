import { addCartItemSchema } from "@/server/contracts/cart";
import { handleApiError, ok, parseJsonBody } from "@/server/contracts/http";
import { assertOriginForCookieWrite, requireUser } from "@/server/services/auth";
import { addCartItem } from "@/server/services/cart";

export async function POST(request: Request) {
  try {
    const user = await requireUser(request);
    assertOriginForCookieWrite(request, user.authKind);
    const body = await parseJsonBody(request, addCartItemSchema);
    const cart = await addCartItem(user.userId, body);
    return ok(cart);
  } catch (err) {
    return handleApiError(err);
  }
}
