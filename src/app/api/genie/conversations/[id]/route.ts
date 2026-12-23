import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError, parseJsonBody } from "@/server/contracts/http";
import {
  deleteConversation,
  getConversationWithMessages,
  renameConversation,
} from "@/server/genie/conversations";
import { loadConversationState } from "@/server/genie/state";
import { assertOriginForCookieWrite, requireUser } from "@/server/services/auth";

const renameSchema = z.object({
  title: z.string().trim().min(1).max(80),
});

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser(request);
    const { id } = await context.params;
    const [conv, state] = await Promise.all([
      getConversationWithMessages(user.userId, id),
      loadConversationState(id),
    ]);
    return NextResponse.json({ data: { ...conv, state } }, { status: 200 });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser(request);
    assertOriginForCookieWrite(request, user.authKind);
    const { id } = await context.params;
    const body = await parseJsonBody(request, renameSchema);
    const updated = await renameConversation(user.userId, id, body.title);
    return NextResponse.json({ data: updated }, { status: 200 });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser(request);
    assertOriginForCookieWrite(request, user.authKind);
    const { id } = await context.params;
    await deleteConversation(user.userId, id);
    return NextResponse.json({ data: { deleted: true } }, { status: 200 });
  } catch (err) {
    return handleApiError(err);
  }
}
