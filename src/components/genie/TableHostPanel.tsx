"use client";

import { useCallback, useEffect, useState } from "react";

export interface HostTableData {
  table_id: string;
  status: string;
  expires_at: string;
  max_members: number;
  restaurant: { id: string; name: string; city: string } | null;
  members: Array<{
    id: string;
    display_name: string;
    diet: string;
    allergens: string[];
    kind: string;
    item_count: number;
    subtotal: number;
  }>;
  waiting_members: string[];
  items: Array<{
    id: string;
    name: string;
    quantity: number;
    line_total: number;
    eater_name: string;
    safe: boolean;
    conflict_reason: string | null;
  }>;
  conflicts: Array<{
    cart_item_id: string;
    dish_name: string;
    eater_name: string;
    message: string;
  }>;
  total: number;
}

export function TableHostPanel({
  city,
  hasCartRestaurant,
  onCartRefresh,
}: {
  city: string;
  hasCartRestaurant: boolean;
  onCartRefresh: () => void;
}) {
  const [table, setTable] = useState<HostTableData | null>(null);
  const [sharePath, setSharePath] = useState<string | null>(null);
  const [restaurants, setRestaurants] = useState<Array<{ id: string; name: string }>>([]);
  const [selectedRestId, setSelectedRestId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const loadStatus = useCallback(async () => {
    const res = await fetch("/api/tables");
    if (!res.ok) return;
    const json = (await res.json()) as { data?: HostTableData | null };
    setTable(json.data ?? null);
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/tables")
      .then((res) => (res.ok ? res.json() : null))
      .then((json: { data?: HostTableData | null } | null) => {
        if (active && json) setTable(json.data ?? null);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!table || table.status !== "open") return;
    const timer = setInterval(() => {
      void loadStatus();
      onCartRefresh();
    }, 3000);
    return () => clearInterval(timer);
  }, [table, loadStatus, onCartRefresh]);

  useEffect(() => {
    if (hasCartRestaurant || table) return;
    let active = true;
    fetch(`/api/restaurants/search?city=${encodeURIComponent(city)}&limit=8`)
      .then((r) => (r.ok ? r.json() : null))
      .then((json: { data?: { restaurants?: Array<{ id: string; name: string }> } } | null) => {
        if (!active) return;
        const list = json?.data?.restaurants ?? [];
        setRestaurants(list);
        if (list[0]) setSelectedRestId(list[0].id);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [city, hasCartRestaurant, table]);

  async function handleStartTable() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/tables", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(
          hasCartRestaurant ? {} : selectedRestId ? { restaurant_id: selectedRestId } : {}
        ),
      });
      const json = (await res.json()) as {
        data?: { share_path?: string };
        error?: { message?: string };
      };
      if (!res.ok || !json.data) {
        setError(json.error?.message ?? "Could not start group table.");
        return;
      }
      setSharePath(json.data.share_path ?? null);
      await loadStatus();
    } catch {
      setError("Network error while starting table.");
    } finally {
      setBusy(false);
    }
  }

  async function handleRemoveMember(memberId: string) {
    if (!table) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/tables/${table.table_id}/members/${memberId}`, {
        method: "DELETE",
      });
      const json = (await res.json()) as {
        data?: HostTableData | null;
        error?: { message?: string };
      };
      if (!res.ok) {
        setError(json.error?.message ?? "Could not remove member.");
        return;
      }
      setTable(json.data ?? null);
      onCartRefresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleCloseTable() {
    if (!table) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/tables/${table.table_id}/close`, { method: "POST" });
      if (res.ok) {
        setTable(null);
        setSharePath(null);
      }
    } finally {
      setBusy(false);
    }
  }

  const fullUrl =
    sharePath && typeof window !== "undefined"
      ? `${window.location.origin}${sharePath}`
      : sharePath;

  return (
    <aside
      aria-label="Group table"
      className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs"
    >
      <div className="flex items-center justify-between border-b border-slate-100 pb-2">
        <h2 className="text-sm font-semibold text-slate-900">Group Table Mode</h2>
        {table && (
          <span className="rounded-full bg-teal-50 px-2 py-0.5 text-[11px] font-semibold text-teal-800">
            {table.members.length}/{table.max_members}
          </span>
        )}
      </div>

      {error && <p className="mt-2 text-xs text-rose-700">{error}</p>}

      {!table ? (
        <div className="mt-2.5 space-y-2 text-xs text-slate-600">
          <p>Invite up to 8 friends with a share link — no signup needed for guests.</p>
          {!hasCartRestaurant && restaurants.length > 0 && (
            <select
              aria-label="Select restaurant for group table"
              value={selectedRestId}
              onChange={(e) => setSelectedRestId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
            >
              {restaurants.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            disabled={busy || (!hasCartRestaurant && !selectedRestId)}
            onClick={() => void handleStartTable()}
            className="w-full rounded-lg border border-teal-700 bg-white px-3 py-1.5 text-xs font-semibold text-teal-800 hover:bg-teal-50 disabled:opacity-50"
          >
            {busy ? "Starting..." : "Start a group table"}
          </button>
        </div>
      ) : (
        <div className="mt-2.5 space-y-2.5 text-xs">
          <p className="font-medium text-teal-900">{table.restaurant?.name}</p>

          {fullUrl && (
            <div className="flex items-center gap-1.5 rounded-lg border border-teal-200 bg-teal-50/70 p-2">
              <input
                type="text"
                readOnly
                aria-label="Share link"
                value={fullUrl}
                className="min-w-0 flex-1 bg-transparent text-[11px] text-teal-950 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard?.writeText(fullUrl);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1500);
                }}
                className="shrink-0 rounded bg-teal-700 px-2 py-1 text-[11px] font-semibold text-white"
              >
                {copied ? "Copied" : "Copy"}
              </button>
            </div>
          )}

          {table.conflicts.length > 0 && (
            <div
              role="alert"
              className="rounded-lg border border-rose-200 bg-rose-50 p-2 text-rose-900"
            >
              <p className="font-semibold">Safety conflict ({table.conflicts.length})</p>
              <ul className="mt-1 space-y-0.5 text-[11px]">
                {table.conflicts.map((c) => (
                  <li key={c.cart_item_id}>
                    {c.dish_name}: {c.message}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <ul className="space-y-1.5">
            {table.members.map((m) => (
              <li
                key={m.id}
                className="flex items-center justify-between gap-2 rounded border border-slate-100 bg-slate-50 px-2 py-1.5"
              >
                <div className="min-w-0">
                  <p className="truncate font-medium text-slate-900">
                    {m.display_name} ({m.kind})
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {m.diet}
                    {m.allergens.length > 0 ? ` · no ${m.allergens.join(", ")}` : ""} ·{" "}
                    {m.item_count === 0
                      ? "Waiting to choose"
                      : `${m.item_count} items (₹${m.subtotal})`}
                  </p>
                </div>
                {m.kind === "guest" && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleRemoveMember(m.id)}
                    className="shrink-0 text-[11px] font-medium text-rose-700 hover:underline"
                  >
                    Remove
                  </button>
                )}
              </li>
            ))}
          </ul>

          <div className="flex gap-2 pt-1">
            <button
              type="button"
              disabled={busy}
              onClick={() => void loadStatus()}
              className="flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
            >
              Refresh
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleCloseTable()}
              className="flex-1 rounded-lg border border-rose-300 bg-white px-2.5 py-1 text-[11px] font-medium text-rose-700 hover:bg-rose-50"
            >
              Close table
            </button>
          </div>
        </div>
      )}
    </aside>
  );
}
