import { SERVED_CITIES, type SafetyCheckResult } from "@/server/contracts/safety";

const SERVED_CITY_MAP = new Map<string, string>(SERVED_CITIES.map((c) => [c.toLowerCase(), c]));

export function isServedCity(city: string): boolean {
  return SERVED_CITY_MAP.has(city.trim().toLowerCase());
}

export function normalizeServedCity(city: string): string | null {
  return SERVED_CITY_MAP.get(city.trim().toLowerCase()) ?? null;
}

export function checkRestaurantOpen(
  isOpen: boolean,
  restaurantName = "Restaurant"
): SafetyCheckResult {
  if (!isOpen) {
    return {
      ok: false,
      code: "RESTAURANT_CLOSED",
      message: `${restaurantName} is currently closed and cannot accept orders.`,
    };
  }
  return {
    ok: true,
    code: "OK",
    message: `${restaurantName} is open.`,
  };
}

export function checkCity(userCity: string, restaurantCity: string): SafetyCheckResult {
  const normalizedUserCity = normalizeServedCity(userCity);
  if (!normalizedUserCity) {
    return {
      ok: true,
      code: "OK",
      message: "User city is outside served city restrictions.",
    };
  }

  if (normalizedUserCity.toLowerCase() !== restaurantCity.trim().toLowerCase()) {
    return {
      ok: false,
      code: "NOT_IN_YOUR_CITY",
      message: `Restaurant is in ${restaurantCity}, which does not match your city (${normalizedUserCity}).`,
    };
  }

  return {
    ok: true,
    code: "OK",
    message: `Restaurant serves ${normalizedUserCity}.`,
  };
}
