import type { OrderStatus } from "@/server/contracts/orders";

export const PROGRESSION_STATUSES: readonly OrderStatus[] = [
  "PLACED",
  "ACCEPTED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
];

export function getSimStepSeconds(): number {
  const raw = process.env.SIM_STEP_SECONDS;
  if (!raw) return 30;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed <= 0) return 30;
  return parsed;
}

export function computeSimulatedTimeline(
  placedAt: Date,
  currentStatus: OrderStatus,
  stepSeconds = getSimStepSeconds(),
  now = new Date()
): {
  status: OrderStatus;
  reachedEvents: Array<{ status: OrderStatus; at: Date }>;
} {
  if (currentStatus === "CANCELLED") {
    return {
      status: "CANCELLED",
      reachedEvents: [],
    };
  }

  const elapsedSeconds = Math.max(0, (now.getTime() - placedAt.getTime()) / 1000);
  const stepIndex = Math.min(
    PROGRESSION_STATUSES.length - 1,
    Math.floor(elapsedSeconds / stepSeconds)
  );

  const reachedEvents: Array<{ status: OrderStatus; at: Date }> = [];
  for (let i = 0; i <= stepIndex; i++) {
    reachedEvents.push({
      status: PROGRESSION_STATUSES[i],
      at: new Date(placedAt.getTime() + i * stepSeconds * 1000),
    });
  }

  return {
    status: PROGRESSION_STATUSES[stepIndex],
    reachedEvents,
  };
}

export function canCancelOrder(status: OrderStatus): boolean {
  return status === "PLACED" || status === "ACCEPTED";
}

export function getNextOrderStatus(status: OrderStatus): OrderStatus | null {
  if (status === "CANCELLED" || status === "DELIVERED") {
    return null;
  }
  const idx = PROGRESSION_STATUSES.indexOf(status);
  if (idx === -1 || idx + 1 >= PROGRESSION_STATUSES.length) {
    return null;
  }
  return PROGRESSION_STATUSES[idx + 1] ?? null;
}

export function computeEtaLeftMinutes(
  placedAt: Date,
  etaMinutes: number,
  status: OrderStatus,
  now = new Date()
): number {
  if (status === "CANCELLED" || status === "DELIVERED") {
    return 0;
  }
  const elapsedMinutes = Math.max(0, (now.getTime() - placedAt.getTime()) / 60_000);
  return Math.max(0, Math.ceil(etaMinutes - elapsedMinutes));
}
