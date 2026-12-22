import fs from "node:fs";
import { eq, like, sql } from "drizzle-orm";
import { getDb, getPool } from "../src/server/db/client";
import { dishes, restaurants, users } from "../src/server/db/schema";

// Only load .env.local if DATABASE_URL is not already set in the shell environment
if (!process.env.DATABASE_URL && fs.existsSync(".env.local")) {
  process.loadEnvFile(".env.local");
}

async function main() {
  const db = getDb();

  const [restaurantRow] = await db.select({ total: sql<number>`count(*)::int` }).from(restaurants);

  const [closedRow] = await db
    .select({ closed: sql<number>`count(*)::int` })
    .from(restaurants)
    .where(eq(restaurants.isOpen, false));

  const [dishRow] = await db.select({ total: sql<number>`count(*)::int` }).from(dishes);

  const perRestaurantResult = await db.execute<{ min_dishes: number; max_dishes: number }>(sql`
    SELECT
      COALESCE(min(c), 0)::int AS min_dishes,
      COALESCE(max(c), 0)::int AS max_dishes
    FROM (
      SELECT count(*)::int AS c
      FROM ${dishes}
      GROUP BY ${dishes.restaurantId}
    ) counts
  `);
  const perRestRow = perRestaurantResult.rows[0];

  const [demoRow] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(users)
    .where(like(users.email, "%@twiggy.test"));

  const tablesResult = await db.execute<{ table_name: string }>(sql`
    SELECT table_name
    FROM information_schema.tables
    WHERE table_schema = 'public'
      AND table_type = 'BASE TABLE'
    ORDER BY table_name
  `);

  const migrationTableResult = await db.execute<{ exists: string | null }>(sql`
    SELECT to_regclass('drizzle.__drizzle_migrations')::text AS exists
  `);

  let appliedMigrations = 0;
  if (migrationTableResult.rows[0]?.exists) {
    const migResult = await db.execute<{ count: number }>(sql`
      SELECT count(*)::int AS count FROM drizzle.__drizzle_migrations
    `);
    appliedMigrations = migResult.rows[0]?.count ?? 0;
  }

  console.log(
    JSON.stringify({
      restaurants: {
        total: restaurantRow?.total ?? 0,
        closed: closedRow?.closed ?? 0,
      },
      dishes: {
        total: dishRow?.total ?? 0,
        min_per_restaurant: perRestRow?.min_dishes ?? 0,
        max_per_restaurant: perRestRow?.max_dishes ?? 0,
      },
      demo_users: demoRow?.count ?? 0,
      tables: tablesResult.rows.map((r) => r.table_name),
      applied_migrations: appliedMigrations,
    })
  );

  await getPool().end();
}

main().catch(async (err) => {
  console.error("Count query failed:", err instanceof Error ? err.message : "unknown error");
  try {
    await getPool().end();
  } catch {
    // ignore pool close error
  }
  process.exit(1);
});
