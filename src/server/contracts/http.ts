import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { AppError } from "@/server/contracts/errors";

export function ok<T>(data: T, status = 200) {
  return NextResponse.json({ data }, { status });
}

export function handleApiError(err: unknown) {
  if (err instanceof AppError) {
    const extra =
      err.code === "GENIE_BUSY"
        ? {
            retry_after_seconds:
              typeof err.details?.retry_after_seconds === "number"
                ? err.details.retry_after_seconds
                : 60,
            quick_order: true,
          }
        : {};
    return NextResponse.json(
      {
        error: {
          code: err.code,
          message: err.message,
          ...extra,
          details: err.details,
        },
      },
      { status: err.status }
    );
  }

  if (err instanceof ZodError) {
    return NextResponse.json(
      {
        error: {
          code: "VALIDATION_ERROR",
          message: "Request validation failed. Check the highlighted fields.",
          details: {
            issues: err.issues.map((issue) => ({
              path: issue.path.join("."),
              message: issue.message,
            })),
          },
        },
      },
      { status: 400 }
    );
  }

  return NextResponse.json(
    {
      error: {
        code: "INTERNAL_ERROR",
        message: "An unexpected server error occurred.",
        details: {},
      },
    },
    { status: 500 }
  );
}

export async function parseJsonBody<T>(
  request: Request,
  schema: { parse: (input: unknown) => T }
): Promise<T> {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    throw new AppError(400, "INVALID_JSON", "Request body must be valid JSON.");
  }
  return schema.parse(raw);
}
