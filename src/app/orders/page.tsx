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
    <div className="min-h-screen">
      <AppHeader />
      <main className="mx-auto max-w-3xl px-6 py-10">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Your Orders</h1>
            <p className="mt-1 text-sm text-slate-600">
              Live order lifecycle simulated deterministically from placement time.
            </p>
          </div>
          {!unauthenticated && (
            <button
              type="button"
              onClick={() => void loadOrders()}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:border-teal-700 hover:text-teal-700"
            >
              Refresh status
            </button>
          )}
        </div>

        {error && (
          <div
            role="alert"
            className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
          >
            {error}
          </div>
        )}

        {notice && (
          <div
            role="status"
            className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-teal-200 bg-teal-50 px-4 py-3 text-sm text-teal-900"
          >
            <span>{notice}</span>
            <Link href="/genie" className="font-semibold underline">
              Preview & confirm in Genie →
            </Link>
          </div>
        )}

        {loading ? (
          <div className="mt-6 rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600">
            Loading orders...
          </div>
        ) : unauthenticated ? (
          <div className="mt-6 rounded-xl border border-slate-200 bg-white p-6 text-center">
            <h2 className="text-lg font-semibold text-slate-900">Sign in required</h2>
            <p className="mt-2 text-sm text-slate-600">
              Log in to view your SafeTable order history and live tracking status.
            </p>
            <div className="mt-4 flex justify-center gap-3">
              <Link
                href="/login"
                className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800"
              >
                Log in
              </Link>
              <Link
                href="/signup"
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:border-teal-700"
              >
                Sign up
              </Link>
            </div>
          </div>
        ) : orders.length === 0 ? (
          <div className="mt-6 rounded-xl border border-slate-200 bg-white p-8 text-center">
            <h2 className="text-base font-semibold text-slate-900">No orders yet</h2>
            <p className="mt-1 text-sm text-slate-600">
              Orders placed via the SafeTable Commerce API will appear here with their live status.
            </p>
          </div>
        ) : (
          <div className="mt-6 space-y-4">
            {orders.map((order) => {
              const cancellable = order.status === "PLACED" || order.status === "ACCEPTED";

              return (
                <article
                  key={order.id}
                  className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h2 className="text-base font-semibold text-slate-900">
                        {order.restaurant_name}
                      </h2>
                      <p className="text-xs text-slate-500">
                        {order.restaurant_city} · Placed{" "}
                        {new Date(order.placed_at).toLocaleString()}
                      </p>
                    </div>
                    <span className="rounded-full bg-teal-50 px-3 py-1 text-xs font-semibold text-teal-800">
                      {order.status}
                    </span>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 pt-3 text-sm text-slate-700">
                    <div>
                      <span className="font-semibold">₹{order.total}</span> · ETA{" "}
                      {order.eta_minutes} mins · {order.address_snapshot}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={reorderingId === order.id}
                        onClick={() => void handleReorder(order.id)}
                        className="rounded-lg bg-teal-700 px-3 py-1 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
                      >
                        {reorderingId === order.id ? "Reordering..." : "Reorder"}
                      </button>
                      {cancellable && (
                        <button
                          type="button"
                          disabled={cancellingId === order.id}
                          onClick={() => void handleCancel(order.id)}
                          className="rounded-lg border border-red-300 px-3 py-1 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-60"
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
