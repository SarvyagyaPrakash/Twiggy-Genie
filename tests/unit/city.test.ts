import { describe, expect, it } from "vitest";
import { AppError } from "@/server/contracts/errors";
import { SERVED_CITIES } from "@/server/contracts/safety";
import { checkCity, normalizeCity, requireServedCity } from "@/server/safety/availability";
import { calculateEtaMinutes, UNSERVED_CITY_FALLBACK_TRAVEL_MINUTES } from "@/server/safety/eta";

describe("city normalization and rules", () => {
  it("normalizes all supported city aliases, extra spaces, and capitals", () => {
    expect(normalizeCity("Bangalore")).toBe("Bengaluru");
    expect(normalizeCity("  bEnGaLuRu ")).toBe("Bengaluru");
    expect(normalizeCity("Bombay")).toBe("Mumbai");
    expect(normalizeCity("  mumbai  ")).toBe("Mumbai");
    expect(normalizeCity("New Delhi")).toBe("Delhi");
    expect(normalizeCity("  new   delhi ")).toBe("Delhi");
    expect(normalizeCity("Delhi NCR")).toBe("Delhi");
    expect(normalizeCity("ncr")).toBe("Delhi");
    expect(normalizeCity("Madras")).toBe("Chennai");
    expect(normalizeCity("Poona")).toBe("Pune");
    expect(normalizeCity("hyderabad")).toBe("Hyderabad");
  });

  it("handles odd and unknown city inputs cleanly", () => {
    expect(normalizeCity("")).toBe("");
    expect(normalizeCity("   ")).toBe("");
    expect(normalizeCity("  Goa  ")).toBe("Goa");
    expect(normalizeCity("  Navi   Mumbai ")).toBe("Navi Mumbai");
  });

  it("enforces served cities in requireServedCity with 400 UNSERVED_CITY", () => {
    expect(requireServedCity("  bangalore ")).toBe("Bengaluru");
    expect(() => requireServedCity("Goa")).toThrowError(AppError);
    try {
      requireServedCity("Goa");
    } catch (err) {
      const appErr = err as AppError;
      expect(appErr.status).toBe(400);
      expect(appErr.code).toBe("UNSERVED_CITY");
      expect(appErr.details.served_cities).toEqual(SERVED_CITIES);
    }
    expect(() => requireServedCity("")).toThrowError(AppError);
  });

  it("checks served vs unserved users cleanly in checkCity", () => {
    expect(checkCity("Bangalore", "Bengaluru").ok).toBe(true);
    const mismatch = checkCity("Bombay", "Bengaluru");
    expect(mismatch.ok).toBe(false);
    expect(mismatch.code).toBe("NOT_IN_YOUR_CITY");

    expect(checkCity("", "Bengaluru").ok).toBe(true);
    expect(checkCity("Goa", "Bengaluru").ok).toBe(true);
  });

  it("computes sane fallback ETA (prep + 15m) when user coordinates are unavailable", () => {
    const eta = calculateEtaMinutes({
      restaurantLat: 13.04221,
      restaurantLng: 77.61355,
      userLat: null,
      userLng: null,
      prepMinutesList: [10, 18],
    });
    expect(eta).toBe(18 + UNSERVED_CITY_FALLBACK_TRAVEL_MINUTES);
    expect(Number.isNaN(eta)).toBe(false);
  });
});
