import { z } from "zod";
import { updateCartItemSchema } from "@/server/contracts/cart";
import { AppError } from "@/server/contracts/errors";
import { handleApiError, ok, parseJsonBody } from "@/server/contracts/http";
import { assertOriginForCookieWrite, requireUser } from "@/server/services/auth";
import { deleteCartItem, updateCartItemQuantity } from "@/server/services/cart";

function parseUuid(id: string): string {
  const parsed = z.string().uuid().safeParse(id);
  if (!parsed.success) {
    throw new AppError(404, "CART_ITEM_NOT_FOUND", "Cart item not found.");
  }
  return parsed.data;
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser(request);
    assertOriginForCookieWrite(request, user.authKind);
    const { id } = await context.params;
    const itemId = parseUuid(id);
    const body = await parseJsonBody(request, updateCartItemSchema);
    const cart = await updateCartItemQuantity(user.userId, itemId, body.quantity);
    return ok(cart);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser(request);
    assertOriginForCookieWrite(request, user.authKind);
    const { id } = await context.params;
    const itemId = parseUuid(id);
    const cart = await deleteCartItem(user.userId, itemId);
    return ok(cart);
  } catch (err) {
    return handleApiError(err);
  }
}
