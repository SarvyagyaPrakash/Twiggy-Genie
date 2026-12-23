import { NextResponse } from "next/server";
import { z } from "zod";
import { AppError } from "@/server/contracts/errors";
import { handleApiError, parseJsonBody } from "@/server/contracts/http";
import { appendMessage, getOrCreateConversation } from "@/server/genie/conversations";
import { loadConversationState, saveConversationState } from "@/server/genie/state";
import { assertOriginForCookieWrite, requireUser } from "@/server/services/auth";
import { placeOrder } from "@/server/services/orders";

const confirmSchema = z.object({
  conversationId: z.string().uuid(),
  confirmationId: z.string().trim().min(1),
});

export async function POST(request: Request) {
  try {
    const user = await requireUser(request);
    assertOriginForCookieWrite(request, user.authKind);
    const body = await parseJsonBody(request, confirmSchema);

    await getOrCreateConversation(user.userId, body.conversationId);
    const state = await loadConversationState(body.conversationId);

    if (!state.pendingConfirmationId || state.pendingConfirmationId !== body.confirmationId) {
      throw new AppError(
        409,
        "CONFIRMATION_MISMATCH",
        "That preview confirmation is no longer active. Please preview the cart again."
      );
    }

    state.confirmedConfirmationId = body.confirmationId;
    state.confirmedAt = new Date();
    await saveConversationState(state);

    const order = await placeOrder(user.userId, body.confirmationId);

    state.pendingConfirmationId = null;
    state.pendingCartHash = null;
    state.pendingExpiresAt = null;
    state.confirmedConfirmationId = null;
    state.confirmedAt = null;
    state.awaitingAck = null;
    await saveConversationState(state);

    await appendMessage(body.conversationId, "assistant", {
      text: `Order placed! Order ID: ${order.id} (Total ₹${order.total}, ETA ${order.eta_minutes} min).`,
      orderData: {
        order_id: order.id,
        restaurant_id: order.restaurant_id,
        restaurant_name: order.restaurant_name,
        status: order.status,
        total: order.total,
        eta_minutes: order.eta_minutes,
        placed_at: order.placed_at,
      },
      quickReplies: ["Track my order"],
    });

    return NextResponse.json({ data: { order, state } }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
