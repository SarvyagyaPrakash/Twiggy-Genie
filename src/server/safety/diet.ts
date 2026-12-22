import type { Diet, SafetyCheckResult, VegType } from "@/server/contracts/safety";

export function checkDiet(
  diet: Diet,
  vegType: VegType,
  jainFriendly: boolean,
  dishName = "This dish"
): SafetyCheckResult {
  switch (diet) {
    case "veg":
      if (vegType !== "veg") {
        return {
          ok: false,
          code: "DIET_MISMATCH",
          message: `${dishName} is ${vegType} and is not allowed for a veg diet.`,
        };
      }
      return { ok: true, code: "OK", message: "Matches veg diet." };

    case "jain":
      if (vegType !== "veg" || !jainFriendly) {
        return {
          ok: false,
          code: "DIET_MISMATCH",
          message: `${dishName} is not Jain-friendly.`,
        };
      }
      return { ok: true, code: "OK", message: "Matches Jain diet." };

    case "eggetarian":
      if (vegType === "nonveg") {
        return {
          ok: false,
          code: "DIET_MISMATCH",
          message: `${dishName} is nonveg and is not allowed for an eggetarian diet.`,
        };
      }
      return { ok: true, code: "OK", message: "Matches eggetarian diet." };

    case "nonveg":
      return { ok: true, code: "OK", message: "Matches nonveg diet." };
  }
}
