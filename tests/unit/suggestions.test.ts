import { beforeEach, describe, expect, it, vi } from "vitest";
import { selectStateAwareToolNames } from "@/server/genie/agent";
import { checkDeterministicPreReply } from "@/server/genie/fast-paths";
import { emptyConversationState } from "@/server/genie/state";
import {
  classifyWeather,
  clearWeatherCacheForTests,
  getIstTimeSlot,
  getSuggestions,
  type SuggestionCatalogEntry,
} from "@/server/services/suggestions";

const FIXTURE_CATALOG: SuggestionCatalogEntry[] = [
  {
    dishId: "D0001",
    dishName: "Idli Sambar",
    vegType: "veg",
    jainFriendly: true,
    allergens: [],
    price: 160,
    prepMinutes: 12,
    rating: 4.5,
    restaurantId: "R001",
    restaurantName: "Tiffin House",
    restaurantCity: "Mumbai",
    cuisine: "South Indian",
    isOpen: true,
    lat: 19.06,
    lng: 72.88,
  },
  {
    dishId: "D0002",
    dishName: "Vada Pav",
    vegType: "veg",
    jainFriendly: false,
    allergens: ["gluten"],
    price: 120,
    prepMinutes: 10,
    rating: 4.4,
    restaurantId: "R002",
    restaurantName: "Mumbai Chaat",
    restaurantCity: "Mumbai",
    cuisine: "Street Food",
    isOpen: true,
    lat: 19.07,
    lng: 72.89,
  },
  {
    dishId: "D0003",
    dishName: "Fruit Custard",
    vegType: "veg",
    jainFriendly: true,
    allergens: ["dairy"],
    price: 180,
    prepMinutes: 8,
    rating: 4.6,
    restaurantId: "R003",
    restaurantName: "Sweet Bowl",
    restaurantCity: "Mumbai",
    cuisine: "Desserts",
    isOpen: true,
    lat: 19.05,
    lng: 72.86,
  },
  {
    dishId: "D0004",
    dishName: "Peanut Chikki",
    vegType: "veg",
    jainFriendly: true,
    allergens: ["peanut"],
    price: 110,
    prepMinutes: 5,
    rating: 4.8,
    restaurantId: "R004",
    restaurantName: "Nutri Treats",
    restaurantCity: "Mumbai",
    cuisine: "Desserts",
    isOpen: true,
    lat: 19.06,
    lng: 72.87,
  },
  {
    dishId: "D0005",
    dishName: "Paneer Biryani",
    vegType: "veg",
    jainFriendly: false,
    allergens: ["dairy"],
    price: 320,
    prepMinutes: 20,
    rating: 4.7,
    restaurantId: "R005",
    restaurantName: "Royal Dum",
    restaurantCity: "Mumbai",
    cuisine: "Biryani",
    isOpen: true,
    lat: 19.08,
    lng: 72.88,
  },
  {
    dishId: "D0006",
    dishName: "Closed Special Dosa",
    vegType: "veg",
    jainFriendly: true,
    allergens: [],
    price: 100,
    prepMinutes: 10,
    rating: 4.9,
    restaurantId: "R006",
    restaurantName: "Closed Diner",
    restaurantCity: "Mumbai",
    cuisine: "South Indian",
    isOpen: false,
    lat: 19.06,
    lng: 72.88,
  },
];

describe("unit: deterministic time & Open-Meteo weather suggestions", () => {
  beforeEach(() => {
    clearWeatherCacheForTests();
  });

  it("maps UTC timestamps accurately to IST meal slots", () => {
    // 08:30 IST = 03:00 UTC -> morning
    expect(getIstTimeSlot(new Date("2026-12-24T03:00:00Z"))).toBe("morning");
    // 13:00 IST = 07:30 UTC -> noon
    expect(getIstTimeSlot(new Date("2026-12-24T07:30:00Z"))).toBe("noon");
    // 16:00 IST = 10:30 UTC -> afternoon
    expect(getIstTimeSlot(new Date("2026-12-24T10:30:00Z"))).toBe("afternoon");
    // 18:30 IST = 13:00 UTC -> evening
    expect(getIstTimeSlot(new Date("2026-12-24T13:00:00Z"))).toBe("evening");
    // 21:30 IST = 16:00 UTC -> night
    expect(getIstTimeSlot(new Date("2026-12-24T16:00:00Z"))).toBe("night");
    // 01:30 IST = 20:00 UTC -> late
    expect(getIstTimeSlot(new Date("2026-12-24T20:00:00Z"))).toBe("late");
  });

  it("classifies rain, cool, hot, and mild Open-Meteo payloads", () => {
    expect(classifyWeather(26, 2.4, 61)).toBe("rain");
    expect(classifyWeather(16, 0, 2)).toBe("cool");
    expect(classifyWeather(34, 0, 0)).toBe("hot");
    expect(classifyWeather(25, 0, 1)).toBe("mild");
  });

  it("suggests rainy comfort food with honest reason while enforcing safety filters", async () => {
    const res = await getSuggestions(
      {
        city: "Mumbai",
        diet: "veg",
        allergens: ["peanut"],
        defaultBudget: 350,
        now: new Date("2026-12-24T13:00:00Z"), // 18:30 IST evening
      },
      {
        catalogLoader: async () => FIXTURE_CATALOG,
        weatherFetcher: async () => ({
          temperatureC: 24.2,
          precipitationMm: 3.1,
          weatherCode: 63,
          condition: "rain",
          fetchedAtMs: new Date("2026-12-24T13:00:00Z").getTime(),
        }),
      }
    );

    expect(res.attribution).toBe("Weather data by Open-Meteo.com");
    expect(res.suggestions.length).toBeLessThanOrEqual(3);
    expect(res.suggestions.some((s) => s.dish_id === "D0004")).toBe(false); // peanut blocked
    expect(res.suggestions.some((s) => s.dish_id === "D0006")).toBe(false); // closed blocked
    expect(res.suggestions[0]?.reason).toContain("It is raining in Mumbai");
    expect(["D0002", "D0005"]).toContain(res.suggestions[0]?.dish_id);
  });

  it("prefers desserts on hot afternoons and respects Jain diet and budget", async () => {
    const res = await getSuggestions(
      {
        city: "Mumbai",
        diet: "jain",
        allergens: [],
        defaultBudget: 200,
        now: new Date("2026-12-24T10:00:00Z"), // 15:30 IST afternoon
      },
      {
        catalogLoader: async () => FIXTURE_CATALOG,
        weatherFetcher: async () => ({
          temperatureC: 35.4,
          precipitationMm: 0,
          weatherCode: 0,
          condition: "hot",
          fetchedAtMs: new Date("2026-12-24T10:00:00Z").getTime(),
        }),
      }
    );

    // Non-jain Vada Pav and over-budget Paneer Biryani must never appear
    expect(res.suggestions.every((s) => s.price <= 200)).toBe(true);
    expect(res.suggestions.some((s) => s.dish_id === "D0002")).toBe(false);
    expect(res.suggestions[0]?.dish_id).toBe("D0003"); // Fruit Custard
    expect(res.suggestions[0]?.reason).toContain("Warm weather in Mumbai (35°C)");
  });

  it("falls back cleanly to IST time-of-day when weather fetch fails and caches 30 min", async () => {
    const failingFetcher = vi.fn(async () => {
      throw new Error("network timeout");
    });

    const fallback = await getSuggestions(
      {
        city: "Mumbai",
        diet: "veg",
        now: new Date("2026-12-24T03:00:00Z"), // 08:30 IST morning
      },
      {
        catalogLoader: async () => FIXTURE_CATALOG,
        weatherFetcher: failingFetcher,
      }
    );

    expect(fallback.weather).toBeNull();
    expect(fallback.suggestions.length).toBeGreaterThan(0);
    expect(fallback.suggestions[0]?.dish_id).toBe("D0001"); // Idli Sambar for morning
    expect(fallback.suggestions[0]?.reason).toBe("Morning breakfast pick in Mumbai");

    // 30-minute per-city cache test
    const cachedFetcher = vi.fn(async () => ({
      temperatureC: 27,
      precipitationMm: 0,
      weatherCode: 1,
      condition: "mild" as const,
      fetchedAtMs: new Date("2026-12-24T03:00:00Z").getTime(),
    }));

    await getSuggestions(
      { city: "Mumbai", now: new Date("2026-12-24T03:00:00Z") },
      { catalogLoader: async () => FIXTURE_CATALOG, weatherFetcher: cachedFetcher }
    );
    await getSuggestions(
      { city: "Mumbai", now: new Date("2026-12-24T03:15:00Z") },
      { catalogLoader: async () => FIXTURE_CATALOG, weatherFetcher: cachedFetcher }
    );
    expect(cachedFetcher).toHaveBeenCalledTimes(1);

    await getSuggestions(
      { city: "Mumbai", now: new Date("2026-12-24T03:35:00Z") },
      { catalogLoader: async () => FIXTURE_CATALOG, weatherFetcher: cachedFetcher }
    );
    expect(cachedFetcher).toHaveBeenCalledTimes(2);
  });

  it("handles unserved city safely and exposes get_suggestions for 'what should I eat?'", async () => {
    const goa = await getSuggestions({ city: "Goa" }, { catalogLoader: async () => [] });
    expect(goa.suggestions).toEqual([]);
    expect(goa.hint).toContain("Bengaluru");

    expect(checkDeterministicPreReply("what should I eat?", 0)).toBeNull();
    const tools = selectStateAwareToolNames("what should I eat?", emptyConversationState("c1"), 0);
    expect(tools.has("get_suggestions")).toBe(true);
  });
});
