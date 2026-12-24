import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError, parseJsonBody } from "@/server/contracts/http";
import { assertOriginForCookieWrite, requireUser } from "@/server/services/auth";
import { getHostTableStatus, startTable } from "@/server/services/tables";

const startTableSchema = z.object({
  restaurant_id: z.string().trim().min(1).optional(),
  replace: z.boolean().optional().default(false),
});

export async function GET(request: Request) {
  try {
    const user = await requireUser(request);
    const url = new URL(request.url);
    const tableId = url.searchParams.get("table_id") ?? undefined;
    const data = await getHostTableStatus(user.userId, tableId);
    return NextResponse.json({ data }, { status: 200 });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireUser(request);
    assertOriginForCookieWrite(request, user.authKind);
    const body = await parseJsonBody(request, startTableSchema);
    const created = await startTable({
      hostUserId: user.userId,
      restaurantId: body.restaurant_id,
      replace: body.replace,
    });
    return NextResponse.json({ data: created }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
