"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

const STEPS = [
  { key: "PLACED", label: "Placed" },
  { key: "ACCEPTED", label: "Accepted" },
  { key: "PREPARING", label: "Preparing" },
  { key: "OUT_FOR_DELIVERY", label: "On the way" },
  { key: "DELIVERED", label: "Delivered" },
] as const;

export interface TrackerOrderSummary {
  order_id?: string;
  restaurant_name?: string;
  status?: string;
  total?: number;
  eta_minutes?: number;
}

export function OrderTrackerCard({
  order,
  onDelivered,
}: {
  order: TrackerOrderSummary;
  onDelivered?: (orderId: string, restaurantName: string) => void;
}) {
  const orderId = order.order_id ?? "";
  const [status, setStatus] = useState(order.status ?? "PLACED");
  const [etaLeft, setEtaLeft] = useState<number>(order.eta_minutes ?? 30);
  const [restaurantName, setRestaurantName] = useState(order.restaurant_name ?? "Restaurant");
  const [streamMode, setStreamMode] = useState<"sse" | "polling">(
    typeof EventSource !== "undefined" ? "sse" : "polling"
  );
  const [cancelling, setCancelling] = useState(false);
  const [cancelErr, setCancelErr] = useState<string | null>(null);
  const deliveredNotifiedRef = useRef(false);

  useEffect(() => {
    if (!orderId) return;
    if (status === "DELIVERED" || status === "CANCELLED") {
      if (status === "DELIVERED" && !deliveredNotifiedRef.current) {
        deliveredNotifiedRef.current = true;
        onDelivered?.(orderId, restaurantName);
      }
      return;
    }

    let closed = false;
    let pollTimer: ReturnType<typeof setInterval> | null = null;
    let source: EventSource | null = null;

    const handleUpdate = (next: {
      status?: string;
      eta_left_minutes?: number;
      restaurant_name?: string;
    }) => {
      if (closed) return;
      if (next.restaurant_name) setRestaurantName(next.restaurant_name);
      if (typeof next.eta_left_minutes === "number") setEtaLeft(next.eta_left_minutes);
      if (next.status) {
        setStatus(next.status);
        if (next.status === "DELIVERED" || next.status === "CANCELLED") {
          source?.close();
          if (pollTimer) clearInterval(pollTimer);
          if (next.status === "DELIVERED" && !deliveredNotifiedRef.current) {
            deliveredNotifiedRef.current = true;
            onDelivered?.(orderId, next.restaurant_name ?? restaurantName);
          }
        }
      }
    };

    const startPollingFallback = () => {
      if (closed || pollTimer) return;
      pollTimer = setInterval(async () => {
        if (!closed) setStreamMode("polling");
        try {
          const res = await fetch(`/api/orders/${orderId}`);
          if (!res.ok) return;
          const json = (await res.json()) as {
            data?: { status?: string; eta_minutes?: number; restaurant_name?: string };
          };
          if (json.data) {
            handleUpdate({
              status: json.data.status,
              restaurant_name: json.data.restaurant_name,
            });
          }
        } catch {
          // retry next tick
        }
      }, 3000);
    };

    if (typeof EventSource !== "undefined") {
      source = new EventSource(`/api/orders/${orderId}/stream`);
      source.addEventListener("status", (ev) => {
        try {
          const parsed = JSON.parse((ev as MessageEvent).data) as {
            status?: string;
            eta_left_minutes?: number;
            restaurant_name?: string;
          };
          setStreamMode("sse");
          handleUpdate(parsed);
        } catch {
          // ignore malformed event
        }
      });
      source.onerror = () => {
        if (source?.readyState === EventSource.CLOSED) {
          startPollingFallback();
        }
      };
    } else {
      startPollingFallback();
    }

    return () => {
      closed = true;
      source?.close();
      if (pollTimer) clearInterval(pollTimer);
    };
  }, [orderId, status, restaurantName, onDelivered]);

  if (!orderId) return null;

  const isCancelled = status === "CANCELLED";
  const currentStepIdx = STEPS.findIndex((s) => s.key === status);
  const canCancel = status === "PLACED" || status === "ACCEPTED";
  const liveMode: "sse" | "polling" | "done" =
    isCancelled || status === "DELIVERED" ? "done" : streamMode;

  async function handleCancel() {
    setCancelling(true);
    setCancelErr(null);
    try {
      const res = await fetch(`/api/orders/${orderId}/cancel`, { method: "POST" });
      const json = (await res.json()) as {
        data?: { status?: string };
        error?: { message?: string };
      };
      if (!res.ok) {
        setCancelErr(json.error?.message ?? "Could not cancel order.");
        return;
      }
      if (json.data?.status) setStatus(json.data.status);
    } catch {
      setCancelErr("Network error cancelling order.");
    } finally {
      setCancelling(false);
    }
  }

  return (
    <div
      className="mt-2 rounded-[14px] border-[1.5px] border-[#2A1E17] bg-[#FAF5E6] p-4 shadow-[3px_3px_0_#2A1E17]"
      aria-live="polite"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="ed-mono text-[10px] font-bold tracking-wider text-[#B62219] uppercase">
            Live Order Tracker · #{orderId.slice(0, 8)}
          </p>
          <p className="ed-serif text-sm font-black text-[#2A1E17] italic">{restaurantName}</p>
        </div>
        <span
          className={`ed-mono rounded-full border border-[#2A1E17] px-2.5 py-0.5 text-[11px] font-bold ${
            isCancelled
              ? "bg-[#DC2F24] text-white"
              : status === "DELIVERED"
                ? "bg-[#3FA688] text-[#10261F]"
                : "bg-[#F9C623] text-[#2A1E17]"
          }`}
        >
          {status}
          {!isCancelled && status !== "DELIVERED" ? ` · ~${etaLeft}m left` : ""}
        </span>
      </div>

      {!isCancelled && (
        <ol className="mt-3 grid grid-cols-5 gap-1 text-center text-[10px]">
          {STEPS.map((s, idx) => {
            const reached = currentStepIdx >= idx;
            return (
              <li key={s.key} className="space-y-1">
                <div
                  className={`h-2 rounded-full border border-[#2A1E17] transition-colors motion-reduce:transition-none ${
                    reached ? "bg-[#3FA688]" : "bg-white"
                  }`}
                />
                <span className={reached ? "font-bold text-[#2A1E17]" : "text-[#4E3B30]"}>
                  {s.label}
                </span>
              </li>
            );
          })}
        </ol>
      )}

      {cancelErr && <p className="mt-2 text-xs font-bold text-[#B62219]">{cancelErr}</p>}

      <div className="ed-mono mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#4E3B30]">
        <span>
          {liveMode === "sse"
            ? "Streaming live updates"
            : liveMode === "polling"
              ? "Polling every 3s"
              : "Order complete"}
        </span>
        <div className="flex items-center gap-2">
          {canCancel && (
            <button
              type="button"
              disabled={cancelling}
              onClick={() => void handleCancel()}
              className="rounded-full border border-[#2A1E17] bg-white px-2.5 py-0.5 font-bold text-[#B62219] hover:bg-[#DC2F24] hover:text-white disabled:opacity-50"
            >
              {cancelling ? "Cancelling..." : "Cancel order"}
            </button>
          )}
          <Link href="/orders" className="font-bold text-[#B62219] hover:underline">
            All orders →
          </Link>
        </div>
      </div>
    </div>
  );
}
