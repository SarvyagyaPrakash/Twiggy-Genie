import fs from "node:fs";
import { and, eq } from "drizzle-orm";
import { getDb, getPool } from "../src/server/db/client";
import {
  confirmations,
  orderEvents,
  orderItems,
  orders,
  profiles,
  users,
} from "../src/server/db/schema";
import {
  generateRandomToken,
  hashPassword,
  hashWithAuthSecret,
} from "../src/server/services/crypto";

if (!process.env.DATABASE_URL && fs.existsSync(".env.local")) {
  process.loadEnvFile(".env.local");
}

const DEMO_PASSWORD = "DemoUser#2026";

const DEMO_USERS = [
  {
    email: "demo.veg@twiggy.test",
    name: "Aarav (Veg, Peanut-Free)",
    city: "Bengaluru",
    addressLine: "12 Indiranagar 100ft Rd, Bengaluru",
    lat: 12.9784,
    lng: 77.6408,
    diet: "veg" as const,
    allergens: ["peanut"],
    defaultBudget: 600,
    pastOrders: [
      {
        restaurantId: "R001",
        daysAgo: 5,
        items: [{ dishId: "D0001", name: "Mysore Masala Dosa", price: 343, quantity: 1 }],
      },
      {
        restaurantId: "R001",
        daysAgo: 2,
        items: [{ dishId: "D0001", name: "Mysore Masala Dosa", price: 343, quantity: 1 }],
      },
      {
        restaurantId: "R007",
        daysAgo: 1,
        items: [{ dishId: "D0151", name: "Rasmalai", price: 148, quantity: 2 }],
      },
    ],
  },
  {
    email: "demo.jain@twiggy.test",
    name: "Diya (Jain, Dairy-Free)",
    city: "Mumbai",
    addressLine: "42 Linking Rd, Bandra West, Mumbai",
    lat: 19.0607,
    lng: 72.8362,
    diet: "jain" as const,
    allergens: ["dairy"],
    defaultBudget: 800,
    pastOrders: [
      {
        restaurantId: "R002",
        daysAgo: 4,
        items: [{ dishId: "D0027", name: "Medu Vada", price: 341, quantity: 1 }],
      },
      {
        restaurantId: "R014",
        daysAgo: 1,
        items: [{ dishId: "D0326", name: "Millet Khichdi", price: 273, quantity: 2 }],
      },
    ],
  },
  {
    email: "demo.nonveg@twiggy.test",
    name: "Rohan (Non-Veg, Shellfish-Free)",
    city: "Chennai",
    addressLine: "18 Cathedral Rd, Gopalapuram, Chennai",
    lat: 13.0489,
    lng: 80.2564,
    diet: "nonveg" as const,
    allergens: ["shellfish"],
    defaultBudget: 1000,
    pastOrders: [
      {
        restaurantId: "R012",
        daysAgo: 6,
        items: [{ dishId: "D0276", name: "Hyderabadi Chicken Biryani", price: 341, quantity: 1 }],
      },
      {
        restaurantId: "R012",
        daysAgo: 2,
        items: [{ dishId: "D0276", name: "Hyderabadi Chicken Biryani", price: 341, quantity: 2 }],
      },
    ],
  },
];

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  if (dryRun) {
    const plan = DEMO_USERS.map((u) => ({
      email: u.email,
      city: u.city,
      diet: u.diet,
      allergens: u.allergens,
      ordersToInsertIfNoneDelivered: u.pastOrders.map((o) => ({
        restaurantId: o.restaurantId,
        daysAgo: o.daysAgo,
        items: o.items.map((i) => `${i.name} x${i.quantity} (₹${i.price})`),
      })),
    }));
    console.log(JSON.stringify({ dryRun: true, demoUsers: plan }, null, 2));
    return;
  }

  const db = getDb();
  const passwordHash = await hashPassword(DEMO_PASSWORD);
  const seededEmails: string[] = [];
  let seededOrders = 0;

  for (const demo of DEMO_USERS) {
    await db.transaction(async (tx) => {
      const [existing] = await tx
        .select({ id: users.id })
        .from(users)
        .where(eq(users.email, demo.email))
        .limit(1);

      let userId: string;
      if (existing) {
        userId = existing.id;
        await tx.update(users).set({ passwordHash, isEval: false }).where(eq(users.id, userId));
      } else {
        const [created] = await tx
          .insert(users)
          .values({
            email: demo.email,
            passwordHash,
            isEval: false,
          })
          .returning({ id: users.id });
        userId = created.id;
      }

      await tx
        .insert(profiles)
        .values({
          userId,
          name: demo.name,
          city: demo.city,
          addressLine: demo.addressLine,
          lat: demo.lat,
          lng: demo.lng,
          diet: demo.diet,
          allergens: demo.allergens,
          defaultBudget: demo.defaultBudget,
        })
        .onConflictDoUpdate({
          target: profiles.userId,
          set: {
            name: demo.name,
            city: demo.city,
            addressLine: demo.addressLine,
            lat: demo.lat,
            lng: demo.lng,
            diet: demo.diet,
            allergens: demo.allergens,
            defaultBudget: demo.defaultBudget,
            updatedAt: new Date(),
          },
        });

      const existingDelivered = await tx
        .select({ id: orders.id })
        .from(orders)
        .where(and(eq(orders.userId, userId), eq(orders.status, "DELIVERED")))
        .limit(1);

      if (existingDelivered.length === 0) {
        for (const past of demo.pastOrders) {
          const placedAt = new Date(Date.now() - past.daysAgo * 24 * 60 * 60 * 1000);
          const total = past.items.reduce((sum, i) => sum + i.price * i.quantity, 0);
          const rawConf = generateRandomToken(24);
          const [conf] = await tx
            .insert(confirmations)
            .values({
              userId,
              tokenHash: hashWithAuthSecret(rawConf),
              cartHash: hashWithAuthSecret(`${userId}:${past.restaurantId}:${past.daysAgo}`),
              total,
              expiresAt: placedAt,
              usedAt: placedAt,
            })
            .returning({ id: confirmations.id });

          const [orderRow] = await tx
            .insert(orders)
            .values({
              userId,
              restaurantId: past.restaurantId,
              total,
              etaMinutes: 28,
              addressSnapshot: `${demo.addressLine}, ${demo.city}`,
              status: "DELIVERED",
              safetyReceipt: { all_passed: true, demo_seed: true },
              confirmationId: conf.id,
              placedAt,
            })
            .returning({ id: orders.id });

          await tx.insert(orderItems).values(
            past.items.map((item) => ({
              orderId: orderRow.id,
              dishId: item.dishId,
              dishNameSnapshot: item.name,
              priceSnapshot: item.price,
              quantity: item.quantity,
            }))
          );

          await tx.insert(orderEvents).values([
            { orderId: orderRow.id, status: "PLACED", at: placedAt },
            {
              orderId: orderRow.id,
              status: "DELIVERED",
              at: new Date(placedAt.getTime() + 180_000),
            },
          ]);
          seededOrders += 1;
        }
      }
    });

    seededEmails.push(demo.email);
  }

  console.log(
    JSON.stringify({ demoUsers: seededEmails.length, emails: seededEmails, seededOrders })
  );
  await getPool().end();
}

main().catch(async (err) => {
  console.error("Demo seed failed:", err instanceof Error ? err.message : err);
  try {
    await getPool().end();
  } catch {
    // ignore
  }
  process.exit(1);
});
