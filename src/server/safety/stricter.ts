import type { Diet, KnownAllergen } from "@/server/contracts/safety";
import { normalizeAllergens } from "@/server/safety/allergens";

const DIET_STRICTNESS: Record<Diet, number> = {
  nonveg: 0,
  eggetarian: 1,
  veg: 2,
  jain: 3,
};

/**
 * Stricter wins: a request may tighten the diet (e.g. nonveg -> veg or jain),
 * but may never relax a stricter diet stored in the user's profile.
 */
export function mergeDiet(profileDiet: Diet, requestDiet?: Diet): Diet {
  if (!requestDiet) {
    return profileDiet;
  }
  return DIET_STRICTNESS[requestDiet] > DIET_STRICTNESS[profileDiet] ? requestDiet : profileDiet;
}

/**
 * Stricter wins: a request may add allergen restrictions,
 * but may never remove allergens stored in the user's profile.
 */
export function mergeAllergens(
  profileAllergens: readonly string[],
  requestAllergens: readonly string[] = []
): KnownAllergen[] {
  const combined = new Set<KnownAllergen>([
    ...normalizeAllergens(profileAllergens),
    ...normalizeAllergens(requestAllergens),
  ]);
  return [...combined];
}
