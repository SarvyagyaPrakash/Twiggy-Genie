import { describe, expect, it } from "vitest";
import { AppError } from "@/server/contracts/errors";
import { KNOWN_ALLERGENS, type Diet, type VegType } from "@/server/contracts/safety";
import { checkAllergens, normalizeAllergen, normalizeAllergens } from "@/server/safety/allergens";
import { checkCity, checkRestaurantOpen } from "@/server/safety/availability";
import { checkDiet } from "@/server/safety/diet";
import {
  calculateEtaMinutes,
  calculateTravelMinutes,
  checkMaxEta,
  haversineKm,
} from "@/server/safety/eta";
import { calculateTotal, checkMoneyRules } from "@/server/safety/money";
import { mergeAllergens, mergeDiet } from "@/server/safety/stricter";
import { checkDishForTable, suggestAlternatives } from "@/server/safety/table";

describe("diet rules", () => {
  const cases: Array<{ diet: Diet; vegType: VegType; jainFriendly: boolean; expectedOk: boolean }> =
    [
      // veg
      { diet: "veg", vegType: "veg", jainFriendly: true, expectedOk: true },
      { diet: "veg", vegType: "veg", jainFriendly: false, expectedOk: true },
      { diet: "veg", vegType: "egg", jainFriendly: false, expectedOk: false },
      { diet: "veg", vegType: "nonveg", jainFriendly: false, expectedOk: false },
      // jain
      { diet: "jain", vegType: "veg", jainFriendly: true, expectedOk: true },
      { diet: "jain", vegType: "veg", jainFriendly: false, expectedOk: false },
      { diet: "jain", vegType: "egg", jainFriendly: false, expectedOk: false },
      { diet: "jain", vegType: "nonveg", jainFriendly: false, expectedOk: false },
      // eggetarian
      { diet: "eggetarian", vegType: "veg", jainFriendly: false, expectedOk: true },
      { diet: "eggetarian", vegType: "egg", jainFriendly: false, expectedOk: true },
      { diet: "eggetarian", vegType: "nonveg", jainFriendly: false, expectedOk: false },
      // nonveg
      { diet: "nonveg", vegType: "veg", jainFriendly: false, expectedOk: true },
      { diet: "nonveg", vegType: "egg", jainFriendly: false, expectedOk: true },
      { diet: "nonveg", vegType: "nonveg", jainFriendly: false, expectedOk: true },
    ];

  it.each(cases)(
    "diet=$diet with vegType=$vegType jainFriendly=$jainFriendly -> ok=$expectedOk",
    ({ diet, vegType, jainFriendly, expectedOk }) => {
      const res = checkDiet(diet, vegType, jainFriendly, "Test Dish");
      expect(res.ok).toBe(expectedOk);
      if (!expectedOk) {
        expect(res.code).toBe("DIET_MISMATCH");
      }
    }
  );
});

describe("allergen normalization and checking", () => {
  it("supports all 7 known allergens", () => {
    for (const allergen of KNOWN_ALLERGENS) {
      expect(normalizeAllergen(allergen)).toEqual([allergen]);
      const blocked = checkAllergens([allergen], [allergen], "Test Dish");
      expect(blocked.ok).toBe(false);
      expect(blocked.code).toBe("ALLERGEN_CONFLICT");

      const allowed = checkAllergens([], [allergen], "Test Dish");
      expect(allowed.ok).toBe(true);
    }
  });

  it("normalizes synonyms, spaces, capitals, and 'nuts'", () => {
    expect(normalizeAllergens(["  NUTS ", "Lactose", "Milk", "WHEAT", "Soya"])).toEqual([
      "peanut",
      "tree_nut",
      "dairy",
      "gluten",
      "soy",
    ]);
    expect(normalizeAllergens(["Prawn", "Seafood", "Groundnut", "Tree Nut"])).toEqual([
      "shellfish",
      "peanut",
      "tree_nut",
    ]);
  });

  it("throws 400 AppError on unrecognized allergen", () => {
    expect(() => normalizeAllergen("cilantro")).toThrowError(AppError);
    try {
      normalizeAllergen("cilantro");
    } catch (err) {
      expect(err).toBeInstanceOf(AppError);
      expect((err as AppError).status).toBe(400);
      expect((err as AppError).code).toBe("UNKNOWN_ALLERGEN");
    }
  });
});

describe("stricter wins", () => {
  it("never relaxes profile diet", () => {
    expect(mergeDiet("jain", "veg")).toBe("jain");
    expect(mergeDiet("jain", "nonveg")).toBe("jain");
    expect(mergeDiet("veg", "eggetarian")).toBe("veg");
    expect(mergeDiet("nonveg", "veg")).toBe("veg");
    expect(mergeDiet("veg", "jain")).toBe("jain");
  });

  it("adds request allergens without removing profile allergens", () => {
    expect(mergeAllergens(["peanut"], ["milk"])).toEqual(["peanut", "dairy"]);
    expect(mergeAllergens(["peanut", "dairy"], [])).toEqual(["peanut", "dairy"]);
  });
});

describe("availability and city rules", () => {
  it("rejects closed restaurants", () => {
    const res = checkRestaurantOpen(false, "Closed Kitchen");
    expect(res.ok).toBe(false);
    expect(res.code).toBe("RESTAURANT_CLOSED");
  });

  it("rejects restaurants in another city when user is in a served city", () => {
    const res = checkCity("Bengaluru", "Mumbai");
    expect(res.ok).toBe(false);
    expect(res.code).toBe("NOT_IN_YOUR_CITY");

    expect(checkCity("Bengaluru", "Bengaluru").ok).toBe(true);
  });

  it("allows restaurants when user city is outside the 6 served cities or empty", () => {
    expect(checkCity("Goa", "Bengaluru").ok).toBe(true);
    expect(checkCity("", "Bengaluru").ok).toBe(true);
  });
});

describe("money and budget rules", () => {
  it("computes total without hidden fees", () => {
    expect(
      calculateTotal([
        { price: 250, quantity: 2 },
        { price: 150, quantity: 1 },
      ])
    ).toBe(650);
  });

  it("allows exactly 2000 without high-value ack, but blocks 2001 without ack", () => {
    const at2000 = checkMoneyRules({ total: 2000 });
    expect(at2000.ok).toBe(true);

    const at2001 = checkMoneyRules({ total: 2001 });
    expect(at2001.ok).toBe(false);
    expect(at2001.blocking?.code).toBe("NEEDS_ACK_HIGH_VALUE");

    const acked2001 = checkMoneyRules({ total: 2001, acknowledgeHighValue: true });
    expect(acked2001.ok).toBe(true);
  });

  it("enforces hard max_total and soft default_budget", () => {
    const overMax = checkMoneyRules({
      total: 501,
      maxTotal: 500,
      acknowledgeOverBudget: true,
    });
    expect(overMax.ok).toBe(false);
    expect(overMax.blocking?.code).toBe("OVER_MAX_TOTAL");

    const overBudget = checkMoneyRules({ total: 501, defaultBudget: 500 });
    expect(overBudget.ok).toBe(false);
    expect(overBudget.blocking?.code).toBe("NEEDS_ACK_OVER_BUDGET");

    const ackedBudget = checkMoneyRules({
      total: 501,
      defaultBudget: 500,
      acknowledgeOverBudget: true,
    });
    expect(ackedBudget.ok).toBe(true);
  });
});

describe("table mode", () => {
  const dish = {
    id: "D0001",
    name: "Peanut Noodles",
    vegType: "veg" as const,
    jainFriendly: true,
    allergens: ["peanut"],
  };

  const owner = { displayName: "Owner", diet: "veg" as const, allergens: [] };
  const members = [
    { id: "m1", displayName: "Asha", diet: "veg" as const, allergens: ["peanut" as const] },
    { id: "m2", displayName: "Ravi", diet: "nonveg" as const, allergens: [] },
  ];

  it("checks shared dish (eaterId = null) against owner AND every member", () => {
    const res = checkDishForTable(dish, { owner, members, eaterId: null });
    expect(res.ok).toBe(false);
    expect(res.code).toBe("ALLERGEN_CONFLICT");
    expect(res.message).toContain("Asha");
  });

  it("allows dish assigned to a non-allergic member", () => {
    const res = checkDishForTable(dish, { owner, members, eaterId: "m2" });
    expect(res.ok).toBe(true);
  });

  it("blocks dish assigned to an allergic member", () => {
    const res = checkDishForTable(dish, { owner, members, eaterId: "m1" });
    expect(res.ok).toBe(false);
    expect(res.code).toBe("ALLERGEN_CONFLICT");
  });
});

describe("ETA calculation", () => {
  it("computes haversine distance, travel time, and max prep + travel", () => {
    const km = haversineKm(12.9716, 77.5946, 12.9716, 77.5946);
    expect(km).toBe(0);
    expect(calculateTravelMinutes(12.9716, 77.5946, 12.9716, 77.5946)).toBe(0);

    const eta = calculateEtaMinutes({
      restaurantLat: 13.04221,
      restaurantLng: 77.61355,
      userLat: 12.9716,
      userLng: 77.5946,
      prepMinutesList: [10, 18, 15],
    });
    expect(eta).toBeGreaterThan(18);
  });

  it("checks max_eta limit cleanly", () => {
    expect(checkMaxEta(28, null).ok).toBe(true);
    expect(checkMaxEta(28, 28).ok).toBe(true);
    const over = checkMaxEta(35, 30);
    expect(over.ok).toBe(false);
    expect(over.code).toBe("OVER_MAX_ETA");
  });
});

describe("suggestAlternatives", () => {
  const owner = { diet: "veg" as const, allergens: ["peanut" as const] };
  const members = [{ id: "m1", displayName: "Jain", diet: "jain" as const, allergens: [] }];

  it("returns up to 3 safe alternatives, preferring same veg_type and closest price", () => {
    const alts = suggestAlternatives({
      targetDish: { id: "D0", vegType: "veg", price: 200 },
      owner,
      members,
      candidates: [
        {
          id: "D1",
          name: "Peanut Curry",
          vegType: "veg",
          jainFriendly: true,
          allergens: ["peanut"],
          price: 200,
          spiceLevel: 2,
          prepMinutes: 10,
          rating: 4.8,
        },
        {
          id: "D2",
          name: "Non-Jain Veg",
          vegType: "veg",
          jainFriendly: false,
          allergens: [],
          price: 205,
          spiceLevel: 2,
          prepMinutes: 10,
          rating: 4.9,
        },
        {
          id: "D3",
          name: "Safe Jain Far Price",
          vegType: "veg",
          jainFriendly: true,
          allergens: [],
          price: 380,
          spiceLevel: 1,
          prepMinutes: 12,
          rating: 4.5,
        },
        {
          id: "D4",
          name: "Safe Jain Close Price",
          vegType: "veg",
          jainFriendly: true,
          allergens: [],
          price: 210,
          spiceLevel: 1,
          prepMinutes: 12,
          rating: 4.3,
        },
        {
          id: "D5",
          name: "Safe Jain Exact Price",
          vegType: "veg",
          jainFriendly: true,
          allergens: [],
          price: 200,
          spiceLevel: 2,
          prepMinutes: 15,
          rating: 4.1,
        },
        {
          id: "D6",
          name: "Safe Jain Extra",
          vegType: "veg",
          jainFriendly: true,
          allergens: [],
          price: 250,
          spiceLevel: 2,
          prepMinutes: 10,
          rating: 4.0,
        },
      ],
    });

    expect(alts.map((a) => a.dish_id)).toEqual(["D5", "D4", "D6"]);
  });
});
