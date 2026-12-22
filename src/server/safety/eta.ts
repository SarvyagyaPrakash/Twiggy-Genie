import type { SafetyCheckResult } from "@/server/contracts/safety";

const EARTH_RADIUS_KM = 6371;
const SPEED_KM_PER_HOUR = 20;

export const UNSERVED_CITY_FALLBACK_TRAVEL_MINUTES = 15;

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const dLat = toRadians(lat2 - lat1);
  const dLng = toRadians(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(lat1)) * Math.cos(toRadians(lat2)) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_KM * c;
}

export function calculateTravelMinutes(
  restaurantLat: number,
  restaurantLng: number,
  userLat: number,
  userLng: number
): number {
  const km = haversineKm(restaurantLat, restaurantLng, userLat, userLng);
  return Math.ceil((km / SPEED_KM_PER_HOUR) * 60);
}

export function calculateEtaMinutes(input: {
  restaurantLat: number;
  restaurantLng: number;
  userLat: number | null;
  userLng: number | null;
  prepMinutesList: readonly number[];
  fallbackTravelMinutes?: number;
}): number {
  const maxPrep = input.prepMinutesList.length > 0 ? Math.max(...input.prepMinutesList) : 0;
  if (input.userLat == null || input.userLng == null) {
    return maxPrep + (input.fallbackTravelMinutes ?? UNSERVED_CITY_FALLBACK_TRAVEL_MINUTES);
  }
  const travel = calculateTravelMinutes(
    input.restaurantLat,
    input.restaurantLng,
    input.userLat,
    input.userLng
  );
  return maxPrep + travel;
}

export function checkMaxEta(etaMinutes: number, maxEta?: number | null): SafetyCheckResult {
  if (maxEta == null) {
    return { ok: true, code: "OK", message: "No max_eta limit." };
  }
  if (etaMinutes > maxEta) {
    return {
      ok: false,
      code: "OVER_MAX_ETA",
      message: `Estimated delivery time (${etaMinutes} min) exceeds max_eta (${maxEta} min).`,
    };
  }
  return {
    ok: true,
    code: "OK",
    message: `ETA ${etaMinutes} min is within max_eta (${maxEta} min).`,
  };
}
