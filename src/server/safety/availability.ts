import { AppError } from "@/server/contracts/errors";
import { SERVED_CITIES, type SafetyCheckResult, type ServedCity } from "@/server/contracts/safety";

const SERVED_CITY_MAP = new Map<string, ServedCity>(SERVED_CITIES.map((c) => [c.toLowerCase(), c]));

const CITY_ALIASES: Record<string, ServedCity> = {
  bangalore: "Bengaluru",
  bengaluru: "Bengaluru",
  bombay: "Mumbai",
  mumbai: "Mumbai",
  "new delhi": "Delhi",
  "delhi ncr": "Delhi",
  ncr: "Delhi",
  delhi: "Delhi",
  madras: "Chennai",
  chennai: "Chennai",
  poona: "Pune",
  pune: "Pune",
  hyderabad: "Hyderabad",
};

/**
 * Normalizes a city string: trims, collapses spaces, ignores case for known
 * Indian city aliases, and returns unknown city strings trimmed as-is.
 */
export function normalizeCity(rawCity: string): string {
  const collapsed = rawCity.trim().replace(/\s+/g, " ");
  if (!collapsed) {
    return "";
  }
  return CITY_ALIASES[collapsed.toLowerCase()] ?? collapsed;
}

export function isServedCity(city: string): boolean {
  const normalized = normalizeCity(city);
  return SERVED_CITY_MAP.has(normalized.toLowerCase());
}

export function normalizeServedCity(city: string): ServedCity | null {
  const normalized = normalizeCity(city);
  return SERVED_CITY_MAP.get(normalized.toLowerCase()) ?? null;
}

export function requireServedCity(rawCity: string): ServedCity {
  const normalized = normalizeCity(rawCity);
  const served = SERVED_CITY_MAP.get(normalized.toLowerCase());
  if (!served) {
    throw new AppError(
      400,
      "UNSERVED_CITY",
      `We currently deliver only in ${SERVED_CITIES.join(", ")}.`,
      { city: normalized, served_cities: SERVED_CITIES }
    );
  }
  return served;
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

  const normalizedRestaurantCity = normalizeCity(restaurantCity);
  if (normalizedUserCity.toLowerCase() !== normalizedRestaurantCity.toLowerCase()) {
    return {
      ok: false,
      code: "NOT_IN_YOUR_CITY",
      message: `Restaurant is in ${normalizedRestaurantCity}, which does not match your city (${normalizedUserCity}).`,
    };
  }

  return {
    ok: true,
    code: "OK",
    message: `Restaurant serves ${normalizedUserCity}.`,
  };
}
