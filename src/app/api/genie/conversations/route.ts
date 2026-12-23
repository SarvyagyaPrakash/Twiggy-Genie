import { NextResponse } from "next/server";
import { handleApiError } from "@/server/contracts/http";
import { listConversations } from "@/server/genie/conversations";
import { requireUser } from "@/server/services/auth";

export async function GET(request: Request) {
  try {
    const user = await requireUser(request);
    const rows = await listConversations(user.userId);
    return NextResponse.json({ data: rows }, { status: 200 });
  } catch (err) {
    return handleApiError(err);
  }
}
