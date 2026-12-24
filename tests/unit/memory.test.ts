import { describe, expect, it } from "vitest";
import { shouldExposeMemoryTool } from "@/server/genie/local-tools";
import { fuzzyScoreRestaurant } from "@/server/services/memory";

describe("unit: fuzzy restaurant matching and local memory tool exposure", () => {
  it("scores exact, partial, and typo-tolerant restaurant hints", () => {
    expect(fuzzyScoreRestaurant("Chaat Hub 1", "Chaat Hub 1")).toBe(1);
    expect(fuzzyScoreRestaurant("Meghana Foods", "meghana")).toBe(0.9);
    expect(fuzzyScoreRestaurant("Meghana Foods", "Megana")).toBeGreaterThanOrEqual(0.6);
    expect(fuzzyScoreRestaurant("Chaat Hub 1", "Sushi Bar")).toBeLessThan(0.5);
  });

  it("exposes recall_usual only when user asks about past/usual orders", () => {
    expect(shouldExposeMemoryTool("get my usual from Chaat Hub")).toBe(true);
    expect(shouldExposeMemoryTool("reorder what I had last time")).toBe(true);
    expect(shouldExposeMemoryTool("spicy veg under 300")).toBe(false);
  });
});
