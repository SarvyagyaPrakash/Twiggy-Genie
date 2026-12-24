import { NextResponse } from "next/server";
import { z } from "zod";
import { AppError } from "@/server/contracts/errors";
import { handleApiError } from "@/server/contracts/http";
import { assertOriginForCookieWrite, requireUser } from "@/server/services/auth";
import { reorderFromOrder } from "@/server/services/memory";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser(request);
    assertOriginForCookieWrite(request, user.authKind);
    const { id } = await context.params;
    const parsed = z.string().uuid().safeParse(id);
    if (!parsed.success) {
      throw new AppError(404, "ORDER_NOT_FOUND", "Order not found.");
    }
    const result = await reorderFromOrder(user.userId, parsed.data);
    return NextResponse.json({ data: result }, { status: 200 });
  } catch (err) {
    return handleApiError(err);
  }
}
