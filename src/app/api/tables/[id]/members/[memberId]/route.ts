import { NextResponse } from "next/server";
import { z } from "zod";
import { AppError } from "@/server/contracts/errors";
import { handleApiError } from "@/server/contracts/http";
import { assertOriginForCookieWrite, requireUser } from "@/server/services/auth";
import { removeTableMember } from "@/server/services/tables";

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string; memberId: string }> }
) {
  try {
    const user = await requireUser(request);
    assertOriginForCookieWrite(request, user.authKind);
    const { id, memberId } = await context.params;
    if (!z.string().uuid().safeParse(id).success) {
      throw new AppError(404, "TABLE_NOT_FOUND", "Table not found.");
    }
    if (!z.string().uuid().safeParse(memberId).success) {
      throw new AppError(404, "MEMBER_NOT_FOUND", "Member not found.");
    }
    const data = await removeTableMember(user.userId, id, memberId);
    return NextResponse.json({ data }, { status: 200 });
  } catch (err) {
    return handleApiError(err);
  }
}
