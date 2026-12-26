import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError, parseJsonBody } from "@/server/contracts/http";
import { assertOriginForCookieWrite } from "@/server/services/auth";
import {
  extractGuestMemberToken,
  getTableRateBucketKey,
  MAX_ITEMS_PER_MEMBER,
  mutateGuestItem,
  resolveTableIdFromShareToken,
} from "@/server/services/tables";

const addSchema = z.object({
  dish_id: z.string().trim().min(1),
  quantity: z.number().int().min(1).max(MAX_ITEMS_PER_MEMBER).optional().default(1),
});

const patchSchema = z.object({
  item_id: z.string().uuid(),
  quantity: z.number().int().min(0).max(MAX_ITEMS_PER_MEMBER),
});

const deleteSchema = z.object({
  item_id: z.string().uuid(),
});

export async function POST(request: Request, context: { params: Promise<{ token: string }> }) {
  try {
    assertOriginForCookieWrite(request, "session");
    const { token } = await context.params;
    const tableId = await resolveTableIdFromShareToken(token);
    const memberToken = extractGuestMemberToken(request, tableId);
    const body = await parseJsonBody(request, addSchema);
    const bucketKey = getTableRateBucketKey(request, `${tableId}:${memberToken ?? "anon"}`);
    const data = await mutateGuestItem(
      token,
      memberToken,
      "add",
      { dish_id: body.dish_id, quantity: body.quantity },
      bucketKey
    );
    return NextResponse.json({ data }, { status: 200 });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(request: Request, context: { params: Promise<{ token: string }> }) {
  try {
    assertOriginForCookieWrite(request, "session");
    const { token } = await context.params;
    const tableId = await resolveTableIdFromShareToken(token);
    const memberToken = extractGuestMemberToken(request, tableId);
    const body = await parseJsonBody(request, patchSchema);
    const bucketKey = getTableRateBucketKey(request, `${tableId}:${memberToken ?? "anon"}`);
    const data = await mutateGuestItem(
      token,
      memberToken,
      "set",
      { item_id: body.item_id, quantity: body.quantity },
      bucketKey
    );
    return NextResponse.json({ data }, { status: 200 });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ token: string }> }) {
  try {
    assertOriginForCookieWrite(request, "session");
    const { token } = await context.params;
    const tableId = await resolveTableIdFromShareToken(token);
    const memberToken = extractGuestMemberToken(request, tableId);
    const body = await parseJsonBody(request, deleteSchema);
    const bucketKey = getTableRateBucketKey(request, `${tableId}:${memberToken ?? "anon"}`);
    const data = await mutateGuestItem(
      token,
      memberToken,
      "remove",
      { item_id: body.item_id },
      bucketKey
    );
    return NextResponse.json({ data }, { status: 200 });
  } catch (err) {
    return handleApiError(err);
  }
}
