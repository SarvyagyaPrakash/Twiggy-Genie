import { AppError } from "@/server/contracts/errors";
import {
  KNOWN_ALLERGENS,
  type KnownAllergen,
  type SafetyCheckResult,
} from "@/server/contracts/safety";

const ALLERGEN_SYNONYMS: Record<string, KnownAllergen[]> = {
  dairy: ["dairy"],
  milk: ["dairy"],
  lactose: ["dairy"],
  gluten: ["gluten"],
  wheat: ["gluten"],
  soy: ["soy"],
  soya: ["soy"],
  peanut: ["peanut"],
  peanuts: ["peanut"],
  groundnut: ["peanut"],
  groundnuts: ["peanut"],
  tree_nut: ["tree_nut"],
  treenut: ["tree_nut"],
  tree_nuts: ["tree_nut"],
  treenuts: ["tree_nut"],
  nuts: ["peanut", "tree_nut"],
  nut: ["peanut", "tree_nut"],
  egg: ["egg"],
  eggs: ["egg"],
  shellfish: ["shellfish"],
  prawn: ["shellfish"],
  prawns: ["shellfish"],
  seafood: ["shellfish"],
};

function canonicalizeKey(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
}

/**
 * Normalizes a single allergen string into one or more known allergens.
 * Throws a 400 AppError if the allergen is not recognized.
 */
export function normalizeAllergen(raw: string): KnownAllergen[] {
  const key = canonicalizeKey(raw);
  const mapped = ALLERGEN_SYNONYMS[key];
  if (!mapped) {
    throw new AppError(
      400,
      "UNKNOWN_ALLERGEN",
      `Unrecognized allergen "${raw}". Allowed values: ${KNOWN_ALLERGENS.join(", ")} (or common synonyms like nuts, milk, lactose, wheat, soya, prawn, seafood, groundnut).`,
      { allergen: raw, allowed: KNOWN_ALLERGENS }
    );
  }
  return mapped;
}

/**
 * Normalizes an array of allergen strings into a deduplicated list of KnownAllergen.
 * Throws a 400 AppError on any unknown allergen.
 */
export function normalizeAllergens(rawList: readonly string[]): KnownAllergen[] {
  const result = new Set<KnownAllergen>();
  for (const item of rawList) {
    for (const normalized of normalizeAllergen(item)) {
      result.add(normalized);
    }
  }
  return [...result];
}

export function checkAllergens(
  dishAllergens: readonly string[],
  personAllergens: readonly KnownAllergen[],
  dishName = "This dish"
): SafetyCheckResult {
  if (personAllergens.length === 0 || dishAllergens.length === 0) {
    return {
      ok: true,
      code: "OK",
      message: "No allergen conflicts.",
    };
  }

  const normalizedDishAllergens = new Set(normalizeAllergens(dishAllergens));
  const conflicts = personAllergens.filter((a) => normalizedDishAllergens.has(a));

  if (conflicts.length > 0) {
    return {
      ok: false,
      code: "ALLERGEN_CONFLICT",
      message: `${dishName} contains ${conflicts.join(", ")}, which conflicts with allergen restrictions.`,
    };
  }

  return {
    ok: true,
    code: "OK",
    message: "No allergen conflicts.",
  };
}
