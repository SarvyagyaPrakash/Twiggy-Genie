import fs from "node:fs";
import { eq } from "drizzle-orm";
import { getDb, getPool } from "../src/server/db/client";
import { profiles, users } from "../src/server/db/schema";
import { hashPassword } from "../src/server/services/crypto";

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
  },
];

async function main() {
  const db = getDb();
  const passwordHash = await hashPassword(DEMO_PASSWORD);
  const seededEmails: string[] = [];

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
    });

    seededEmails.push(demo.email);
  }

  console.log(JSON.stringify({ demoUsers: seededEmails.length, emails: seededEmails }));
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
