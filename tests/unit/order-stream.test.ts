import { describe, expect, it } from "vitest";
import {
  createOrderSseStream,
  parseLastEventIndex,
  type OrderStreamSnapshot,
} from "@/server/services/order-stream";

async function readStreamText(stream: ReadableStream<Uint8Array>): Promise<string> {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let out = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    out += decoder.decode(value, { stream: true });
  }
  return out;
}

function parseStatusEvents(sseText: string) {
  return sseText
    .split("\n\n")
    .filter((chunk) => chunk.includes("event: status"))
    .map((chunk) => {
      const id = chunk.match(/^id:\s*(.+)$/m)?.[1] ?? "";
      const dataStr = chunk.match(/^data:\s*(.+)$/m)?.[1] ?? "{}";
      return { id, data: JSON.parse(dataStr) as { status: string; eta_left_minutes: number } };
    });
}

describe("unit: order SSE tracking stream", () => {
  it("streams statuses in chronological order with retry hint through DELIVERED", async () => {
    const placedAt = new Date("2026-12-24T10:00:00.000Z");
    let tick = 0;
    const baseSnapshot: OrderStreamSnapshot = {
      id: "ord-1",
      status: "PLACED",
      placedAt,
      cancelledAt: null,
      etaMinutes: 25,
      restaurantName: "Spice Garden",
    };

    const stream = createOrderSseStream({
      userId: "u1",
      orderId: "ord-1",
      initialSnapshot: baseSnapshot,
      lastEventId: null,
      stepSeconds: 30,
      pollIntervalMs: 10,
      maxDurationMs: 5_000,
      readSnapshot: async () => baseSnapshot,
      nowFn: () => {
        const t = new Date(placedAt.getTime() + tick * 35_000);
        tick += 1;
        return t;
      },
    });

    const text = await readStreamText(stream);
    expect(text).toContain("retry: 3000");
    const events = parseStatusEvents(text);
    expect(events.map((e) => e.data.status)).toEqual([
      "PLACED",
      "ACCEPTED",
      "PREPARING",
      "OUT_FOR_DELIVERY",
      "DELIVERED",
    ]);
    expect(events[events.length - 1].data.eta_left_minutes).toBe(0);
  });

  it("closes cleanly at maxDurationMs and resumes cleanly from Last-Event-ID", async () => {
    const placedAt = new Date("2026-12-24T10:00:00.000Z");
    const baseSnapshot: OrderStreamSnapshot = {
      id: "ord-2",
      status: "PLACED",
      placedAt,
      cancelledAt: null,
      etaMinutes: 25,
      restaurantName: "Spice Garden",
    };

    const stream1 = createOrderSseStream({
      userId: "u1",
      orderId: "ord-2",
      initialSnapshot: baseSnapshot,
      lastEventId: null,
      stepSeconds: 30,
      pollIntervalMs: 20,
      maxDurationMs: 30,
      readSnapshot: async () => baseSnapshot,
      nowFn: () => new Date(placedAt.getTime() + 35_000),
    });

    const text1 = await readStreamText(stream1);
    expect(text1).toContain("event: reconnect");
    const ev1 = parseStatusEvents(text1);
    expect(ev1.map((e) => e.data.status)).toEqual(["PLACED", "ACCEPTED"]);
    const lastId = ev1[ev1.length - 1].id;
    expect(parseLastEventIndex(lastId)).toBe(1);

    const stream2 = createOrderSseStream({
      userId: "u1",
      orderId: "ord-2",
      initialSnapshot: baseSnapshot,
      lastEventId: lastId,
      stepSeconds: 30,
      pollIntervalMs: 10,
      maxDurationMs: 1_000,
      readSnapshot: async () => baseSnapshot,
      nowFn: () => new Date(placedAt.getTime() + 130_000),
    });

    const text2 = await readStreamText(stream2);
    const ev2 = parseStatusEvents(text2);
    expect(ev2.map((e) => e.data.status)).toEqual(["PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"]);
  });

  it("emits CANCELLED and never advances cancelled orders", async () => {
    const placedAt = new Date("2026-12-24T10:00:00.000Z");
    const cancelledSnapshot: OrderStreamSnapshot = {
      id: "ord-3",
      status: "CANCELLED",
      placedAt,
      cancelledAt: new Date("2026-12-24T10:01:00.000Z"),
      etaMinutes: 25,
      restaurantName: "Spice Garden",
    };

    const stream = createOrderSseStream({
      userId: "u1",
      orderId: "ord-3",
      initialSnapshot: cancelledSnapshot,
      lastEventId: null,
      stepSeconds: 30,
      pollIntervalMs: 10,
      maxDurationMs: 1_000,
      readSnapshot: async () => cancelledSnapshot,
      nowFn: () => new Date(placedAt.getTime() + 500_000),
    });

    const text = await readStreamText(stream);
    const events = parseStatusEvents(text);
    expect(events).toHaveLength(1);
    expect(events[0].data.status).toBe("CANCELLED");
    expect(events[0].data.eta_left_minutes).toBe(0);
  });
});
