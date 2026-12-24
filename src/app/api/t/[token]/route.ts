import { NextResponse } from "next/server";
import { handleApiError } from "@/server/contracts/http";
import {
  extractGuestMemberToken,
  getGuestTableView,
  resolveTableIdFromShareToken,
} from "@/server/services/tables";

export async function GET(request: Request, context: { params: Promise<{ token: string }> }) {
  try {
    const { token } = await context.params;
    const tableId = await resolveTableIdFromShareToken(token);
    const memberToken = extractGuestMemberToken(request, tableId);
    const data = await getGuestTableView(token, memberToken);
    return NextResponse.json({ data }, { status: 200 });
  } catch (err) {
    return handleApiError(err);
  }
}
