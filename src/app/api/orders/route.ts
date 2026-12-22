import { handleApiError, ok, parseJsonBody } from "@/server/contracts/http";
import { placeOrderSchema } from "@/server/contracts/orders";
import { assertOriginForCookieWrite, requireUser } from "@/server/services/auth";
import { listOrders, placeOrder } from "@/server/services/orders";

export async function GET(request: Request) {
  try {
    const user = await requireUser(request);
    const data = await listOrders(user.userId);
    return ok(data);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireUser(request);
    assertOriginForCookieWrite(request, user.authKind);
    const body = await parseJsonBody(request, placeOrderSchema);
    const order = await placeOrder(user.userId, body.confirmation_id);
    return ok(order, 201);
  } catch (err) {
    return handleApiError(err);
  }
}
