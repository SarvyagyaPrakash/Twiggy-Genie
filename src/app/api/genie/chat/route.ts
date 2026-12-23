import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError, parseJsonBody } from "@/server/contracts/http";
import { runGenieTurn } from "@/server/genie/agent";
import {
  appendMessage,
  enforceGenieCaps,
  getConversationWithMessages,
  getOrCreateConversation,
  resolveMcpUrl,
} from "@/server/genie/conversations";
import { loadConversationState, saveConversationState } from "@/server/genie/state";
import { assertOriginForCookieWrite, requireUser } from "@/server/services/auth";
import { getCart } from "@/server/services/cart";
import { getProfile } from "@/server/services/profile";

const chatBodySchema = z.object({
  conversationId: z.string().uuid().optional(),
  message: z
    .string()
    .trim()
    .min(1, "Message is required.")
    .max(2000, "Message must be under 2000 characters."),
  provider: z.string().trim().max(60).optional(),
});

export async function POST(request: Request) {
  try {
    const user = await requireUser(request);
    assertOriginForCookieWrite(request, user.authKind);
    const body = await parseJsonBody(request, chatBodySchema);

    await enforceGenieCaps(user.userId);
    const conv = await getOrCreateConversation(user.userId, body.conversationId, body.message);
    const [profile, cart, state, convHistory] = await Promise.all([
      getProfile(user.userId),
      getCart(user.userId),
      loadConversationState(conv.id),
      getConversationWithMessages(user.userId, conv.id),
    ]);

    const history = convHistory.messages
      .filter((m) => m.role === "user" || m.role === "assistant")
      .slice(-8)
      .map((m) => {
        const parts = (m.parts ?? {}) as { text?: string };
        return {
          role: m.role as "user" | "assistant",
          content: String(parts.text ?? ""),
        };
      });

    await appendMessage(conv.id, "user", { text: body.message });

    const result = await runGenieTurn({
      profile: {
        userId: user.userId,
        city: profile.city,
        diet: profile.diet,
        allergens: profile.allergens,
        defaultBudget: profile.default_budget,
      },
      conversationId: conv.id,
      message: body.message,
      history,
      state,
      cartItemCount: cart.items.length,
      mcpUrl: resolveMcpUrl(request),
      providerFilter: body.provider ?? "auto",
    });

    await Promise.all([
      saveConversationState(result.state),
      appendMessage(conv.id, "assistant", {
        text: result.reply,
        toolTrace: result.toolTrace,
        quickReplies: result.quickReplies,
        previewData: result.previewData,
        orderData: result.orderData,
      }),
    ]);

    const payload = {
      conversationId: conv.id,
      reply: result.reply,
      toolTrace: result.toolTrace,
      state: result.state,
      usage: result.usage,
      quickReplies: result.quickReplies,
      injectionFlagged: result.injectionFlagged,
      previewData: result.previewData,
      orderData: result.orderData,
    };

    const mode = new URL(request.url).searchParams.get("mode");
    if (mode === "json") {
      return NextResponse.json(payload, { status: 200 });
    }

    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      start(controller) {
        for (const step of result.toolTrace) {
          controller.enqueue(encoder.encode(`event: trace\ndata: ${JSON.stringify(step)}\n\n`));
        }
        controller.enqueue(
          encoder.encode(`event: text\ndata: ${JSON.stringify({ delta: result.reply })}\n\n`)
        );
        controller.enqueue(encoder.encode(`event: done\ndata: ${JSON.stringify(payload)}\n\n`));
        controller.close();
      },
    });

    return new Response(stream, {
      status: 200,
      headers: {
        "content-type": "text/event-stream; charset=utf-8",
        "cache-control": "no-cache, no-transform",
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
