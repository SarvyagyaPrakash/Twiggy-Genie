"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { AppHeader } from "@/components/AppHeader";

interface OrderSummary {
  id: string;
  restaurant_name: string;
  restaurant_city: string;
  total: number;
  eta_minutes: number;
  address_snapshot: string;
  status: string;
  placed_at: string;
}

export default function OrdersPage() {
  const [loading, setLoading] = useState(true);
  const [unauthenticated, setUnauthenticated] = useState(false);
  const [orders, setOrders] = useState<OrderSummary[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [reorderingId, setReorderingId] = useState<string | null>(null);

  const loadOrders = useCallback(async () => {
    try {
      const res = await fetch("/api/orders");
      if (res.status === 401) {
        setUnauthenticated(true);
        setError(null);
        return;
      }
      const json = (await res.json()) as {
        data?: OrderSummary[];
        error?: { message?: string };
      };
      if (!res.ok || !json.data) {
        setError(json.error?.message ?? "Failed to load orders.");
        return;
      }
      setError(null);
      setOrders(json.data);
    } catch {
      setError("Network error while loading orders.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/orders")
      .then(async (res) => {
        if (!active) return;
        if (res.status === 401) {
          setUnauthenticated(true);
          return;
        }
        const json = (await res.json()) as {
          data?: OrderSummary[];
          error?: { message?: string };
        };
        if (!res.ok || !json.data) {
          setError(json.error?.message ?? "Failed to load orders.");
          return;
        }
        setOrders(json.data);
      })
      .catch(() => {
        if (active) setError("Network error while loading orders.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  async function handleCancel(orderId: string) {
    setCancellingId(orderId);
    setError(null);
    try {
      const res = await fetch(`/api/orders/${orderId}/cancel`, {
        method: "POST",
      });
      const json = (await res.json()) as { error?: { message?: string } };
      if (!res.ok) {
        setError(json.error?.message ?? "Could not cancel order.");
        return;
      }
      await loadOrders();
    } catch {
      setError("Network error while cancelling order.");
    } finally {
      setCancellingId(null);
    }
  }

  async function handleReorder(orderId: string) {
    setReorderingId(orderId);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/orders/${orderId}/reorder`, { method: "POST" });
      const json = (await res.json()) as {
        data?: {
          added_items: Array<{ name: string; quantity: number }>;
          blocked_items: Array<{ name: string; message: string }>;
        };
        error?: { message?: string };
      };
      if (!res.ok || !json.data) {
        setError(json.error?.message ?? "Could not reorder items.");
        return;
      }
      const blockedNote =
        json.data.blocked_items.length > 0
          ? ` Skipped: ${json.data.blocked_items.map((b) => `${b.name} (${b.message})`).join("; ")}.`
          : "";
      setNotice(`Added ${json.data.added_items.length} item(s) to your cart.${blockedNote}`);
    } catch {
      setError("Network error while reordering.");
    } finally {
      setReorderingId(null);
    }
  }

  return (
    <div className="ed-shell min-h-screen">
      <AppHeader />
      <div
        className="ed-drip-divider"
        style={
          {
            "--drip-top": "#F9C623",
            "--drip-bottom": "#FAF5E6",
          } as React.CSSProperties
        }
        aria-hidden="true"
      />
      <main className="ed-enter mx-auto max-w-3xl px-4 py-8 sm:px-6 sm:py-10">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#2A1E17]/20 pb-5">
          <div>
            <p className="ed-mono text-[11px] font-bold tracking-[0.12em] text-[#B62219] uppercase">
              ORDER LEDGER · LIVE SIMULATOR
            </p>
            <h1 className="ed-serif mt-1.5 text-3xl font-black text-[#2A1E17] italic sm:text-4xl">
              Your Orders
            </h1>
            <p className="mt-1 text-sm text-[#4E3B30]">
              Live order lifecycle simulated deterministically from placement time.
            </p>
          </div>
          {!unauthenticated && (
            <button
              type="button"
              onClick={() => void loadOrders()}
              className="rounded-full border-[1.5px] border-[#2A1E17] bg-white px-4 py-2 text-xs font-bold text-[#2A1E17] shadow-[2px_2px_0_#2A1E17] transition hover:-translate-y-0.5 hover:bg-[#F9C623] active:scale-[0.97]"
            >
              Refresh status
            </button>
          )}
        </div>

        {error && (
          <div
            role="alert"
            className="mt-5 rounded-[12px] border-[1.5px] border-[#2A1E17] bg-[#DC2F24] px-4 py-3 text-sm font-medium text-white"
          >
            {error}
          </div>
        )}

        {notice && (
          <div
            role="status"
            className="mt-5 flex flex-wrap items-center justify-between gap-2 rounded-[12px] border-[1.5px] border-[#2A1E17] bg-[#3FA688] px-4 py-3 text-sm font-bold text-[#10261F]"
          >
            <span>{notice}</span>
            <Link href="/genie" className="underline underline-offset-2">
              Preview & confirm in Genie →
            </Link>
          </div>
        )}

        {loading ? (
          <div className="ed-card mt-6 p-6 text-sm text-[#4E3B30]">Loading orders...</div>
        ) : unauthenticated ? (
          <div className="ed-card mt-6 p-8 text-center">
            <h2 className="ed-serif text-2xl font-black text-[#2A1E17] italic">Sign in required</h2>
            <p className="mt-2 text-sm text-[#4E3B30]">
              Log in to view your SafeTable order history and live tracking status.
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-3">
              <Link
                href="/login"
                className="inline-flex min-h-[42px] items-center rounded-full border-[1.5px] border-[#2A1E17] bg-[#2A1E17] px-6 text-sm font-semibold text-[#FAF5E6] transition hover:bg-[#3C2B22]"
              >
                Log in
              </Link>
              <Link
                href="/signup"
                className="inline-flex min-h-[42px] items-center rounded-full border-[1.5px] border-[#2A1E17] bg-[#FAF5E6] px-6 text-sm font-semibold text-[#2A1E17] transition hover:bg-white"
              >
                Sign up
              </Link>
            </div>
          </div>
        ) : orders.length === 0 ? (
          <div className="ed-card mt-6 p-8 text-center">
            <h2 className="ed-serif text-2xl font-black text-[#2A1E17] italic">No orders yet</h2>
            <p className="mt-2 text-sm text-[#4E3B30]">
              Orders placed via Genie Chat or the SafeTable Commerce API will appear here.
            </p>
            <Link
              href="/genie"
              className="mt-5 inline-flex min-h-[42px] items-center rounded-full border-[1.5px] border-[#2A1E17] bg-[#F9C623] px-5 text-sm font-bold text-[#2A1E17] shadow-[2px_2px_0_#2A1E17]"
            >
              Order with Genie →
            </Link>
          </div>
        ) : (
          <div className="mt-6 space-y-4">
            {orders.map((order) => {
              const cancellable = order.status === "PLACED" || order.status === "ACCEPTED";
              const isCancelled = order.status === "CANCELLED";

              return (
                <article
                  key={order.id}
                  className="ed-card p-5 transition duration-150 hover:-translate-y-0.5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h2 className="ed-serif text-xl font-black text-[#2A1E17] italic">
                        {order.restaurant_name}
                      </h2>
                      <p className="ed-mono mt-0.5 text-xs text-[#4E3B30]">
                        {order.restaurant_city} · Placed{" "}
                        {new Date(order.placed_at).toLocaleString()}
                      </p>
                    </div>
                    <span
                      className={`ed-mono rounded-full border border-[#2A1E17] px-3 py-1 text-xs font-bold ${
                        isCancelled ? "bg-[#DC2F24] text-white" : "bg-[#3FA688] text-[#10261F]"
                      }`}
                    >
                      {order.status}
                    </span>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-4 border-t border-[#2A1E17]/15 pt-3.5 text-sm text-[#2A1E17]">
                    <div>
                      <span className="ed-mono font-bold">₹{order.total}</span> · ETA{" "}
                      {order.eta_minutes} mins ·{" "}
                      <span className="text-[#4E3B30]">{order.address_snapshot}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={reorderingId === order.id}
                        onClick={() => void handleReorder(order.id)}
                        className="rounded-full border-[1.5px] border-[#2A1E17] bg-[#2A1E17] px-4 py-1.5 text-xs font-bold text-[#FAF5E6] transition hover:bg-[#3C2B22] disabled:opacity-60"
                      >
                        {reorderingId === order.id ? "Reordering..." : "Reorder"}
                      </button>
                      {cancellable && (
                        <button
                          type="button"
                          disabled={cancellingId === order.id}
                          onClick={() => void handleCancel(order.id)}
                          className="rounded-full border-[1.5px] border-[#2A1E17] bg-[#FAF5E6] px-4 py-1.5 text-xs font-bold text-[#B62219] transition hover:bg-[#DC2F24] hover:text-white disabled:opacity-60"
                        >
                          {cancellingId === order.id ? "Cancelling..." : "Cancel order"}
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}
