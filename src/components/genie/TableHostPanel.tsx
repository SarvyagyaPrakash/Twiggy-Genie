"use client";

import { useCallback, useEffect, useState } from "react";
import { EditorialSelect } from "@/components/EditorialSelect";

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
    <aside aria-label="Group table" className="ed-card p-4">
      <div className="flex items-center justify-between border-b border-[#2A1E17]/15 pb-2.5">
        <h2 className="ed-serif text-base font-black text-[#2A1E17] italic">Group Table Mode</h2>
        {table && (
          <span className="ed-mono rounded-full border border-[#2A1E17] bg-[#3FA688] px-2 py-0.5 text-[11px] font-bold text-[#10261F]">
            {table.members.length}/{table.max_members}
          </span>
        )}
      </div>

      {error && <p className="mt-2 text-xs font-bold text-[#B62219]">{error}</p>}

      {!table ? (
        <div className="mt-2.5 space-y-2 text-xs text-[#4E3B30]">
          <p>Invite up to 8 friends with a share link — no signup needed for guests.</p>
          {!hasCartRestaurant && restaurants.length > 0 && (
            <EditorialSelect
              compact
              ariaLabel="Select restaurant for group table"
              value={selectedRestId}
              onChange={setSelectedRestId}
              options={restaurants.map((r) => ({ value: r.id, label: r.name }))}
            />
          )}
          <button
            type="button"
            disabled={busy || (!hasCartRestaurant && !selectedRestId)}
            onClick={() => void handleStartTable()}
            className="w-full rounded-full border-[1.5px] border-[#2A1E17] bg-[#FAF5E6] px-3 py-1.5 text-xs font-bold text-[#2A1E17] hover:bg-[#F9C623] disabled:opacity-50"
          >
            {busy ? "Starting..." : "Start a group table"}
          </button>
        </div>
      ) : (
        <div className="mt-2.5 space-y-2.5 text-xs">
          <p className="ed-mono font-bold text-[#B62219]">{table.restaurant?.name}</p>

          {fullUrl && (
            <div className="flex items-center gap-1.5 rounded-[10px] border border-[#2A1E17] bg-[#F9C623] p-2">
              <input
                type="text"
                readOnly
                aria-label="Share link"
                value={fullUrl}
                className="ed-mono min-w-0 flex-1 bg-transparent text-[11px] font-medium text-[#2A1E17] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard?.writeText(fullUrl);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1500);
                }}
                className="shrink-0 rounded-full border border-[#2A1E17] bg-[#2A1E17] px-2.5 py-1 text-[11px] font-bold text-[#FAF5E6]"
              >
                {copied ? "Copied" : "Copy"}
              </button>
            </div>
          )}

          {table.conflicts.length > 0 && (
            <div
              role="alert"
              className="rounded-[10px] border border-[#2A1E17] bg-[#DC2F24] p-2 text-white"
            >
              <p className="font-bold">Safety conflict ({table.conflicts.length})</p>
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
                className="flex items-center justify-between gap-2 rounded-[10px] border border-[#2A1E17] bg-[#FAF5E6] px-2.5 py-1.5"
              >
                <div className="min-w-0">
                  <p className="truncate font-bold text-[#2A1E17]">
                    {m.display_name} ({m.kind})
                  </p>
                  <p className="ed-mono text-[11px] text-[#4E3B30]">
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
                    className="shrink-0 text-[11px] font-bold text-[#B62219] hover:underline"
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
              className="flex-1 rounded-full border border-[#2A1E17] bg-[#FAF5E6] px-2.5 py-1 text-[11px] font-bold text-[#2A1E17] hover:bg-white"
            >
              Refresh
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleCloseTable()}
              className="flex-1 rounded-full border border-[#2A1E17] bg-white px-2.5 py-1 text-[11px] font-bold text-[#B62219] hover:bg-[#DC2F24] hover:text-white"
            >
              Close table
            </button>
          </div>
        </div>
      )}
    </aside>
  );
}
