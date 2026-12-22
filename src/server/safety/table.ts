import type {
  DishForSafety,
  PersonRestrictions,
  SafetyCheckResult,
  VegType,
} from "@/server/contracts/safety";
import { checkAllergens } from "@/server/safety/allergens";
import { checkDiet } from "@/server/safety/diet";

export function checkDishForPerson(
  dish: DishForSafety,
  person: PersonRestrictions
): SafetyCheckResult {
  const who = person.displayName ?? "you";
  const dietResult = checkDiet(person.diet, dish.vegType, dish.jainFriendly, dish.name);
  if (!dietResult.ok) {
    return {
      ok: false,
      code: dietResult.code,
      message: `${dietResult.message} (for ${who})`,
    };
  }

  const allergenResult = checkAllergens(dish.allergens, person.allergens, dish.name);
  if (!allergenResult.ok) {
    return {
      ok: false,
      code: allergenResult.code,
      message: `${allergenResult.message} (for ${who})`,
    };
  }

  return {
    ok: true,
    code: "OK",
    message: `${dish.name} is safe for ${who}.`,
  };
}

export interface TableMemberRestrictions extends PersonRestrictions {
  id: string;
}

export function checkDishForTable(
  dish: DishForSafety,
  options: {
    owner: PersonRestrictions;
    members: readonly TableMemberRestrictions[];
    eaterId?: string | null;
  }
): SafetyCheckResult {
  if (options.eaterId) {
    const member = options.members.find((m) => m.id === options.eaterId);
    if (!member) {
      return {
        ok: false,
        code: "EATER_NOT_FOUND",
        message: "Selected table member was not found on this cart.",
      };
    }
    return checkDishForPerson(dish, member);
  }

  // Shared dish (eaterId is null/undefined): check owner AND every table member
  const people: PersonRestrictions[] = [
    { ...options.owner, displayName: options.owner.displayName ?? "owner" },
    ...options.members,
  ];

  for (const person of people) {
    const result = checkDishForPerson(dish, person);
    if (!result.ok) {
      return result;
    }
  }

  return {
    ok: true,
    code: "OK",
    message: `${dish.name} is safe for everyone at the table.`,
  };
}

export interface AlternativeCandidate extends DishForSafety {
  price: number;
  spiceLevel: number;
  prepMinutes: number;
  rating: number;
}

export interface SuggestedAlternative {
  dish_id: string;
  name: string;
  price: number;
  veg_type: VegType;
  spice_level: number;
  allergens: string[];
  prep_minutes: number;
}

export function suggestAlternatives(input: {
  targetDish: Pick<AlternativeCandidate, "id" | "vegType" | "price">;
  candidates: readonly AlternativeCandidate[];
  owner: PersonRestrictions;
  members: readonly TableMemberRestrictions[];
  eaterId?: string | null;
  limit?: number;
}): SuggestedAlternative[] {
  const maxItems = input.limit ?? 3;
  return input.candidates
    .filter(
      (candidate) =>
        candidate.id !== input.targetDish.id &&
        checkDishForTable(candidate, {
          owner: input.owner,
          members: input.members,
          eaterId: input.eaterId,
        }).ok
    )
    .sort((a, b) => {
      const aSameGroup = a.vegType === input.targetDish.vegType ? 0 : 1;
      const bSameGroup = b.vegType === input.targetDish.vegType ? 0 : 1;
      if (aSameGroup !== bSameGroup) return aSameGroup - bSameGroup;
      const aDiff = Math.abs(a.price - input.targetDish.price);
      const bDiff = Math.abs(b.price - input.targetDish.price);
      if (aDiff !== bDiff) return aDiff - bDiff;
      if (b.rating !== a.rating) return b.rating - a.rating;
      return a.id.localeCompare(b.id);
    })
    .slice(0, maxItems)
    .map((dish) => ({
      dish_id: dish.id,
      name: dish.name,
      price: dish.price,
      veg_type: dish.vegType,
      spice_level: dish.spiceLevel,
      allergens: [...dish.allergens],
      prep_minutes: dish.prepMinutes,
    }));
}
