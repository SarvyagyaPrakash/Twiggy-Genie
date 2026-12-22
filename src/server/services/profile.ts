import { eq, sql, type SQL } from "drizzle-orm";
import { AppError } from "@/server/contracts/errors";
import type { Diet } from "@/server/contracts/safety";
import { getDb } from "@/server/db/client";
import { profiles } from "@/server/db/schema";
import { normalizeAllergens } from "@/server/safety/allergens";
import { requireServedCity } from "@/server/safety/availability";

export async function getProfile(userId: string) {
  const db = getDb();
  const [profile] = await db
    .select({
      user_id: profiles.userId,
      name: profiles.name,
      city: profiles.city,
      address_line: profiles.addressLine,
      lat: profiles.lat,
      lng: profiles.lng,
      diet: profiles.diet,
      allergens: profiles.allergens,
      default_budget: profiles.defaultBudget,
      updated_at: profiles.updatedAt,
    })
    .from(profiles)
    .where(eq(profiles.userId, userId))
    .limit(1);

  if (!profile) {
    throw new AppError(404, "PROFILE_NOT_FOUND", "User profile not found.");
  }

  return profile;
}

export async function updateProfile(
  userId: string,
  input: {
    name?: string;
    city?: string;
    address_line?: string;
    lat?: number | null;
    lng?: number | null;
    diet?: Diet;
    allergens?: string[];
    default_budget?: number | null;
  }
) {
  const db = getDb();
  const normalizedAllergens =
    input.allergens !== undefined ? normalizeAllergens(input.allergens) : undefined;

  const updates: {
    name?: string;
    city?: string;
    addressLine?: string;
    lat?: number | null;
    lng?: number | null;
    diet?: Diet;
    allergens?: string[];
    defaultBudget?: number | null;
    updatedAt: SQL;
  } = {
    updatedAt: sql`clock_timestamp()`,
  };

  if (input.name !== undefined) updates.name = input.name;
  if (input.city !== undefined) updates.city = requireServedCity(input.city);
  if (input.address_line !== undefined) updates.addressLine = input.address_line;
  if (input.lat !== undefined) updates.lat = input.lat;
  if (input.lng !== undefined) updates.lng = input.lng;
  if (input.diet !== undefined) updates.diet = input.diet;
  if (normalizedAllergens !== undefined) updates.allergens = normalizedAllergens;
  if (input.default_budget !== undefined) updates.defaultBudget = input.default_budget;

  const [updated] = await db
    .update(profiles)
    .set(updates)
    .where(eq(profiles.userId, userId))
    .returning({
      user_id: profiles.userId,
      name: profiles.name,
      city: profiles.city,
      address_line: profiles.addressLine,
      lat: profiles.lat,
      lng: profiles.lng,
      diet: profiles.diet,
      allergens: profiles.allergens,
      default_budget: profiles.defaultBudget,
      updated_at: profiles.updatedAt,
    });

  if (!updated) {
    throw new AppError(404, "PROFILE_NOT_FOUND", "User profile not found.");
  }

  return updated;
}
