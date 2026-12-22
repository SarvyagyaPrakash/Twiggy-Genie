import { describe, expect, it } from "vitest";
import {
  canCancelOrder,
  computeEtaLeftMinutes,
  computeSimulatedTimeline,
  getNextOrderStatus,
} from "@/server/services/simulator";

describe("order lifecycle simulator", () => {
  const placedAt = new Date("2026-12-22T10:00:00.000Z");

  it("advances through all 5 stages based on SIM_STEP_SECONDS", () => {
    const step0 = computeSimulatedTimeline(placedAt, "PLACED", 30, new Date(placedAt.getTime()));
    expect(step0.status).toBe("PLACED");
    expect(step0.reachedEvents.map((e) => e.status)).toEqual(["PLACED"]);

    const step1 = computeSimulatedTimeline(
      placedAt,
      "PLACED",
      30,
      new Date(placedAt.getTime() + 30_000)
    );
    expect(step1.status).toBe("ACCEPTED");

    const step2 = computeSimulatedTimeline(
      placedAt,
      "PLACED",
      30,
      new Date(placedAt.getTime() + 60_000)
    );
    expect(step2.status).toBe("PREPARING");

    const step3 = computeSimulatedTimeline(
      placedAt,
      "PLACED",
      30,
      new Date(placedAt.getTime() + 90_000)
    );
    expect(step3.status).toBe("OUT_FOR_DELIVERY");

    const step4 = computeSimulatedTimeline(
      placedAt,
      "PLACED",
      30,
      new Date(placedAt.getTime() + 500_000)
    );
    expect(step4.status).toBe("DELIVERED");
    expect(step4.reachedEvents).toHaveLength(5);
  });

  it("never advances a cancelled order", () => {
    const res = computeSimulatedTimeline(
      placedAt,
      "CANCELLED",
      30,
      new Date(placedAt.getTime() + 500_000)
    );
    expect(res.status).toBe("CANCELLED");
    expect(res.reachedEvents).toEqual([]);
  });

  it("allows cancellation only in PLACED or ACCEPTED", () => {
    expect(canCancelOrder("PLACED")).toBe(true);
    expect(canCancelOrder("ACCEPTED")).toBe(true);
    expect(canCancelOrder("PREPARING")).toBe(false);
    expect(canCancelOrder("OUT_FOR_DELIVERY")).toBe(false);
    expect(canCancelOrder("DELIVERED")).toBe(false);
    expect(canCancelOrder("CANCELLED")).toBe(false);
  });

  it("computes next status and remaining ETA minutes", () => {
    expect(getNextOrderStatus("PLACED")).toBe("ACCEPTED");
    expect(getNextOrderStatus("DELIVERED")).toBeNull();
    expect(getNextOrderStatus("CANCELLED")).toBeNull();

    expect(
      computeEtaLeftMinutes(placedAt, 30, "PLACED", new Date(placedAt.getTime() + 10 * 60_000))
    ).toBe(20);
    expect(computeEtaLeftMinutes(placedAt, 30, "DELIVERED", placedAt)).toBe(0);
    expect(computeEtaLeftMinutes(placedAt, 30, "CANCELLED", placedAt)).toBe(0);
  });
});
