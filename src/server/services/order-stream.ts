import { and, eq } from "drizzle-orm";
import { AppError } from "@/server/contracts/errors";
import type { OrderStatus } from "@/server/contracts/orders";
import { getDb } from "@/server/db/client";
import { orders, restaurants } from "@/server/db/schema";
import {
  computeEtaLeftMinutes,
  computeSimulatedTimeline,
  getNextOrderStatus,
  getSimStepSeconds,
  PROGRESSION_STATUSES,
} from "@/server/services/simulator";

export interface OrderStreamSnapshot {
  id: string;
  status: OrderStatus;
  placedAt: Date;
  cancelledAt: Date | null;
  etaMinutes: number;
  restaurantName: string;
}

export async function readOrderStreamSnapshot(
  userId: string,
  orderId: string
): Promise<OrderStreamSnapshot> {
  const db = getDb();
  const [row] = await db
    .select({
      id: orders.id,
      status: orders.status,
      placedAt: orders.placedAt,
      cancelledAt: orders.cancelledAt,
      etaMinutes: orders.etaMinutes,
      restaurantName: restaurants.name,
    })
    .from(orders)
    .innerJoin(restaurants, eq(orders.restaurantId, restaurants.id))
    .where(and(eq(orders.id, orderId), eq(orders.userId, userId)))
    .limit(1);

  if (!row) {
    throw new AppError(404, "ORDER_NOT_FOUND", "Order not found.");
  }

  return {
    id: row.id,
    status: row.status as OrderStatus,
    placedAt: row.placedAt,
    cancelledAt: row.cancelledAt,
    etaMinutes: row.etaMinutes,
    restaurantName: row.restaurantName,
  };
}

export function parseLastEventIndex(lastEventId: string | null): number {
  if (!lastEventId) return -1;
  const trimmed = lastEventId.trim();
  if (trimmed === "cancel") return PROGRESSION_STATUSES.length;
  const prefix = trimmed.split(":")[0];
  const idx = Number(prefix);
  if (Number.isInteger(idx) && idx >= 0 && idx < PROGRESSION_STATUSES.length) {
    return idx;
  }
  const byStatus = PROGRESSION_STATUSES.indexOf(trimmed as OrderStatus);
  return byStatus;
}

export function buildStatusSseChunk(
  id: string,
  payload: {
    order_id: string;
    restaurant_name: string;
    status: OrderStatus;
    eta_minutes: number;
    eta_left_minutes: number;
    next_status: OrderStatus | null;
    at: string;
    cancelled_at: string | null;
  }
): string {
  return `id: ${id}\nevent: status\ndata: ${JSON.stringify(payload)}\n\n`;
}

export interface CreateOrderSseStreamOptions {
  userId: string;
  orderId: string;
  initialSnapshot: OrderStreamSnapshot;
  lastEventId: string | null;
  maxDurationMs?: number;
  pollIntervalMs?: number;
  retryMs?: number;
  stepSeconds?: number;
  signal?: AbortSignal;
  readSnapshot?: (userId: string, orderId: string) => Promise<OrderStreamSnapshot>;
  nowFn?: () => Date;
}

export function createOrderSseStream(
  opts: CreateOrderSseStreamOptions
): ReadableStream<Uint8Array> {
  const maxDurationMs = opts.maxDurationMs ?? 50_000;
  const pollIntervalMs = opts.pollIntervalMs ?? 2_000;
  const retryMs = opts.retryMs ?? 3_000;
  const readSnapshot = opts.readSnapshot ?? readOrderStreamSnapshot;
  const nowFn = opts.nowFn ?? (() => new Date());
  const stepSeconds = opts.stepSeconds ?? getSimStepSeconds();
  const encoder = new TextEncoder();

  return new ReadableStream<Uint8Array>({
    async start(controller) {
      const startedAt = Date.now();
      let lastIdx = parseLastEventIndex(opts.lastEventId);
      let snapshot = opts.initialSnapshot;
      const cancelledSent = opts.lastEventId?.trim() === "cancel";

      const send = (chunk: string) => {
        if (opts.signal?.aborted) return;
        controller.enqueue(encoder.encode(chunk));
      };

      send(`retry: ${retryMs}\n\n`);

      try {
        while (!opts.signal?.aborted) {
          const now = nowFn();
          if (snapshot.status === "CANCELLED") {
            if (!cancelledSent) {
              send(
                buildStatusSseChunk("cancel", {
                  order_id: snapshot.id,
                  restaurant_name: snapshot.restaurantName,
                  status: "CANCELLED",
                  eta_minutes: snapshot.etaMinutes,
                  eta_left_minutes: 0,
                  next_status: null,
                  at: (snapshot.cancelledAt ?? now).toISOString(),
                  cancelled_at: (snapshot.cancelledAt ?? now).toISOString(),
                })
              );
            }
            break;
          }

          const simulated = computeSimulatedTimeline(
            snapshot.placedAt,
            snapshot.status,
            stepSeconds,
            now
          );

          for (let i = Math.max(0, lastIdx + 1); i < simulated.reachedEvents.length; i++) {
            const ev = simulated.reachedEvents[i];
            const etaLeft = computeEtaLeftMinutes(
              snapshot.placedAt,
              snapshot.etaMinutes,
              ev.status,
              now
            );
            send(
              buildStatusSseChunk(`${i}:${ev.status}`, {
                order_id: snapshot.id,
                restaurant_name: snapshot.restaurantName,
                status: ev.status,
                eta_minutes: snapshot.etaMinutes,
                eta_left_minutes: etaLeft,
                next_status: getNextOrderStatus(ev.status),
                at: ev.at.toISOString(),
                cancelled_at: null,
              })
            );
            lastIdx = i;
          }

          if (simulated.status === "DELIVERED") {
            break;
          }

          const elapsed = Date.now() - startedAt;
          if (elapsed >= maxDurationMs) {
            send(`event: reconnect\ndata: ${JSON.stringify({ reason: "window_end" })}\n\n`);
            break;
          }

          const waitMs = Math.min(pollIntervalMs, Math.max(10, maxDurationMs - elapsed));
          await new Promise<void>((resolve) => {
            const timer = setTimeout(resolve, waitMs);
            if (opts.signal) {
              const onAbort = () => {
                clearTimeout(timer);
                resolve();
              };
              if (opts.signal.aborted) {
                clearTimeout(timer);
                resolve();
              } else {
                opts.signal.addEventListener("abort", onAbort, { once: true });
              }
            }
          });

          if (opts.signal?.aborted) break;
          // Read-only poll to detect external cancellation without mutating DB state.
          snapshot = await readSnapshot(opts.userId, opts.orderId);
        }
      } catch {
        // Stream ends gracefully on transient read failure so EventSource can reconnect.
      } finally {
        try {
          controller.close();
        } catch {
          // already closed
        }
      }
    },
  });
}
