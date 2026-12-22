import type {
  DishForSafety,
  PersonRestrictions,
  SafetyCheckResult,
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
