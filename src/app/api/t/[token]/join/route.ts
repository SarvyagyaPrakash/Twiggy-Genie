import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError, parseJsonBody } from "@/server/contracts/http";
import { dietSchema } from "@/server/contracts/safety";
import { assertOriginForCookieWrite } from "@/server/services/auth";
import {
  extractGuestMemberToken,
  getTableRateBucketKey,
  guestCookieNameForTable,
  joinOrUpdateGuestMember,
  resolveTableIdFromShareToken,
} from "@/server/services/tables";

const joinSchema = z.object({
  display_name: z.string().trim().min(1).max(60),
  diet: dietSchema.default("veg"),
  allergens: z.array(z.string().trim()).max(20).optional().default([]),
});

export async function POST(request: Request, context: { params: Promise<{ token: string }> }) {
  try {
    assertOriginForCookieWrite(request, "session");
    const { token } = await context.params;
    const tableId = await resolveTableIdFromShareToken(token);
    const existingMemberToken = extractGuestMemberToken(request, tableId);
    const body = await parseJsonBody(request, joinSchema);
    const bucketKey = getTableRateBucketKey(request, tableId);

    const result = await joinOrUpdateGuestMember(
      token,
      {
        memberToken: existingMemberToken,
        display_name: body.display_name,
        diet: body.diet,
        allergens: body.allergens,
      },
      bucketKey
    );

    const response = NextResponse.json(
      {
        data: result.table,
        ...(result.member_token ? { member_token: result.member_token } : {}),
      },
      { status: 200 }
    );

    if (result.member_token) {
      response.cookies.set(guestCookieNameForTable(result.table.table_id), result.member_token, {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        path: "/",
        maxAge: 24 * 60 * 60,
      });
    }

    return response;
  } catch (err) {
    return handleApiError(err);
  }
}
