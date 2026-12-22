import fs from "node:fs";
import path from "node:path";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb, getPool } from "../src/server/db/client";
import { dishes, restaurants } from "../src/server/db/schema";

// Only load .env.local if DATABASE_URL is not already set in the shell environment
if (!process.env.DATABASE_URL && fs.existsSync(".env.local")) {
  process.loadEnvFile(".env.local");
}

const restaurantSeedSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  city: z.string().min(1),
  cuisine: z.string().min(1),
  description: z.string(),
  lat: z.number(),
  lng: z.number(),
  rating: z.number(),
  open_hours: z.string().min(1),
  is_open: z.boolean(),
  price_band: z.number().int().min(1).max(4),
});

const dishSeedSchema = z.object({
  id: z.string().min(1),
  restaurant_id: z.string().min(1),
  name: z.string().min(1),
  veg_type: z.enum(["veg", "egg", "nonveg"]),
  jain_friendly: z.boolean(),
  spice_level: z.number().int().min(0).max(5),
  allergens: z.array(z.string()),
  price: z.number().int().positive(),
  prep_minutes: z.number().int().positive(),
  rating: z.number(),
});

async function main() {
  const dataDir = path.resolve(process.cwd(), "data");
  const rawRestaurants = JSON.parse(
    fs.readFileSync(path.join(dataDir, "restaurants.json"), "utf8")
  ) as unknown;
  const rawDishes = JSON.parse(
    fs.readFileSync(path.join(dataDir, "dishes.json"), "utf8")
  ) as unknown;

  const parsedRestaurants = z.array(restaurantSeedSchema).parse(rawRestaurants);
  const parsedDishes = z.array(dishSeedSchema).parse(rawDishes);

  const db = getDb();

  const RESTAURANT_BATCH_SIZE = 50;
  for (let i = 0; i < parsedRestaurants.length; i += RESTAURANT_BATCH_SIZE) {
    const batch = parsedRestaurants.slice(i, i + RESTAURANT_BATCH_SIZE).map((r) => ({
      id: r.id,
      name: r.name,
      city: r.city,
      cuisine: r.cuisine,
      description: r.description,
      lat: r.lat,
      lng: r.lng,
      rating: r.rating,
      openHours: r.open_hours,
      isOpen: r.is_open,
      priceBand: r.price_band,
    }));

    await db
      .insert(restaurants)
      .values(batch)
      .onConflictDoUpdate({
        target: restaurants.id,
        set: {
          name: sql`excluded.name`,
          city: sql`excluded.city`,
          cuisine: sql`excluded.cuisine`,
          description: sql`excluded.description`,
          lat: sql`excluded.lat`,
          lng: sql`excluded.lng`,
          rating: sql`excluded.rating`,
          openHours: sql`excluded.open_hours`,
          isOpen: sql`excluded.is_open`,
          priceBand: sql`excluded.price_band`,
        },
      });
  }

  const DISH_BATCH_SIZE = 250;
  for (let i = 0; i < parsedDishes.length; i += DISH_BATCH_SIZE) {
    const batch = parsedDishes.slice(i, i + DISH_BATCH_SIZE).map((d) => ({
      id: d.id,
      restaurantId: d.restaurant_id,
      name: d.name,
      vegType: d.veg_type,
      jainFriendly: d.jain_friendly,
      spiceLevel: d.spice_level,
      allergens: d.allergens,
      price: d.price,
      prepMinutes: d.prep_minutes,
      rating: d.rating,
    }));

    await db
      .insert(dishes)
      .values(batch)
      .onConflictDoUpdate({
        target: dishes.id,
        set: {
          restaurantId: sql`excluded.restaurant_id`,
          name: sql`excluded.name`,
          vegType: sql`excluded.veg_type`,
          jainFriendly: sql`excluded.jain_friendly`,
          spiceLevel: sql`excluded.spice_level`,
          allergens: sql`excluded.allergens`,
          price: sql`excluded.price`,
          prepMinutes: sql`excluded.prep_minutes`,
          rating: sql`excluded.rating`,
        },
      });
  }

  const [restaurantCountRow] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(restaurants);
  const [closedCountRow] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(restaurants)
    .where(eq(restaurants.isOpen, false));
  const [dishCountRow] = await db.select({ count: sql<number>`count(*)::int` }).from(dishes);

  console.log(
    JSON.stringify({
      restaurants: restaurantCountRow?.count ?? 0,
      closedRestaurants: closedCountRow?.count ?? 0,
      dishes: dishCountRow?.count ?? 0,
    })
  );

  await getPool().end();
}

main().catch(async (err) => {
  console.error("Seed failed:", err instanceof Error ? err.message : err);
  try {
    await getPool().end();
  } catch {
    // ignore pool close error
  }
  process.exit(1);
});
