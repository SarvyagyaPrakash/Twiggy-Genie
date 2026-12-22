import { NextResponse } from "next/server";
import { evalTokenSchema } from "@/server/contracts/auth";
import { handleApiError, parseJsonBody } from "@/server/contracts/http";
import { createEvalToken } from "@/server/services/auth";

export async function POST(request: Request) {
  try {
    const body = await parseJsonBody(request, evalTokenSchema);
    const result = await createEvalToken(body);
    return NextResponse.json({ token: result.token }, { status: 200 });
  } catch (err) {
    return handleApiError(err);
  }
}
