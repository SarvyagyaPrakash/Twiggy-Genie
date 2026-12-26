import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError, parseJsonBody } from "@/server/contracts/http";
import { dietSchema } from "@/server/contracts/safety";
import {
  assertOriginForCookieWrite,
  createGuestSession,
  SESSION_COOKIE_NAME,
} from "@/server/services/auth";

const guestSchema = z.object({
  diet: dietSchema.default("veg"),
  allergens: z.array(z.string()).max(20).optional().default([]),
  city: z.string().trim().min(1).default("Bengaluru"),
  name: z.string().trim().max(80).optional(),
});

export async function POST(request: Request) {
  try {
    assertOriginForCookieWrite(request, "session");
    const body = await parseJsonBody(request, guestSchema);
    const clientIp =
      request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
      request.headers.get("x-real-ip")?.trim() ??
      "local";
    const created = await createGuestSession({ ...body, clientIp });

    const response = NextResponse.json(
      {
        data: {
          user_id: created.user.id,
          is_demo: created.user.isDemo,
          profile: created.profile,
        },
      },
      { status: 200 }
    );

    response.cookies.set(SESSION_COOKIE_NAME, created.sessionToken, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      expires: created.expiresAt,
    });

    return response;
  } catch (err) {
    return handleApiError(err);
  }
}
