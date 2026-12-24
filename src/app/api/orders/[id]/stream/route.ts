import { z } from "zod";
import { AppError } from "@/server/contracts/errors";
import { handleApiError } from "@/server/contracts/http";
import { requireUser } from "@/server/services/auth";
import { createOrderSseStream, readOrderStreamSnapshot } from "@/server/services/order-stream";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser(request);
    const { id } = await context.params;
    const parsed = z.string().uuid().safeParse(id);
    if (!parsed.success) {
      throw new AppError(404, "ORDER_NOT_FOUND", "Order not found.");
    }

    const initialSnapshot = await readOrderStreamSnapshot(user.userId, parsed.data);
    const lastEventId = request.headers.get("last-event-id");
    const stream = createOrderSseStream({
      userId: user.userId,
      orderId: parsed.data,
      initialSnapshot,
      lastEventId,
      signal: request.signal,
    });

    return new Response(stream, {
      status: 200,
      headers: {
        "content-type": "text/event-stream; charset=utf-8",
        "cache-control": "no-cache, no-transform",
        connection: "keep-alive",
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
