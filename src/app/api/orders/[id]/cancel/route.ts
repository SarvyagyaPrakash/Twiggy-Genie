import { z } from "zod";
import { AppError } from "@/server/contracts/errors";
import { handleApiError, ok } from "@/server/contracts/http";
import { assertOriginForCookieWrite, requireUser } from "@/server/services/auth";
import { cancelOrder } from "@/server/services/orders";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser(request);
    assertOriginForCookieWrite(request, user.authKind);
    const { id } = await context.params;
    const parsed = z.string().uuid().safeParse(id);
    if (!parsed.success) {
      throw new AppError(404, "ORDER_NOT_FOUND", "Order not found.");
    }
    const order = await cancelOrder(user.userId, parsed.data);
    return ok(order);
  } catch (err) {
    return handleApiError(err);
  }
}
