import { handleApiError, ok } from "@/server/contracts/http";
import { assertOriginForCookieWrite, requireUser } from "@/server/services/auth";
import { clearCart, getCart } from "@/server/services/cart";

export async function GET(request: Request) {
  try {
    const user = await requireUser(request);
    const cart = await getCart(user.userId);
    return ok(cart);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(request: Request) {
  try {
    const user = await requireUser(request);
    assertOriginForCookieWrite(request, user.authKind);
    const cart = await clearCart(user.userId);
    return ok(cart);
  } catch (err) {
    return handleApiError(err);
  }
}
