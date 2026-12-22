import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { getDb, isDatabaseConfigured } from "@/server/db/client";

export const dynamic = "force-dynamic";

export async function GET() {
  const timestamp = new Date().toISOString();

  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      {
        data: {
          status: "ok",
          app: "ok",
          db: "not_configured",
          timestamp,
        },
      },
      { status: 200 }
    );
  }

  try {
    const db = getDb();
    await db.execute(sql`SELECT 1`);
    return NextResponse.json(
      {
        data: {
          status: "ok",
          app: "ok",
          db: "ok",
          timestamp,
        },
      },
      { status: 200 }
    );
  } catch {
    return NextResponse.json(
      {
        error: {
          code: "DB_UNAVAILABLE",
          message: "Database health check failed.",
          details: {},
        },
      },
      { status: 503 }
    );
  }
}
