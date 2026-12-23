"use client";

import { useState } from "react";

interface QuickDishResult {
  restaurantName: string;
  etaMinutes: number;
  dishId: string;
  dishName: string;
  price: number;
}

export function QuickOrderPanel({
  onCartUpdated,
  onPreviewReady,
}: {
  onCartUpdated: () => Promise<void>;
  onPreviewReady: (preview: Record<string, unknown>) => void;
}) {
  const [query, setQuery] = useState("");
  const [maxPrice, setMaxPrice] = useState("300");
  const [minSpice, setMinSpice] = useState("1");
  const [qty, setQty] = useState("1");
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<QuickDishResult[]>([]);
  const [msg, setMsg] = useState<string | null>(null);

  async function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setMsg(null);
    try {
      const params = new URLSearchParams();
      if (query.trim()) params.set("query", query.trim());
      if (maxPrice.trim()) params.set("max_price", maxPrice.trim());
      if (minSpice.trim() && Number(minSpice) > 1) params.set("min_spice", minSpice.trim());

      const res = await fetch(`/api/restaurants/search?${params.toString()}`);
      const json = (await res.json()) as {
        data?: {
          restaurants?: Array<{
            name: string;
            eta_minutes: number;
            dishes: Array<{ id: string; name: string; price: number }>;
          }>;
        };
        error?: { message?: string };
      };
      if (!res.ok) {
        setMsg(json.error?.message ?? "Search failed.");
        return;
      }
      const flat: QuickDishResult[] = [];
      for (const r of json.data?.restaurants ?? []) {
        for (const d of r.dishes.slice(0, 2)) {
          flat.push({
            restaurantName: r.name,
            etaMinutes: r.eta_minutes,
            dishId: d.id,
            dishName: d.name,
            price: d.price,
          });
        }
      }
      setResults(flat.slice(0, 6));
      if (flat.length === 0) setMsg("No matching safe dishes found.");
    } catch {
      setMsg("Network error searching dishes.");
    } finally {
      setLoading(false);
    }
  }

  async function handleQuickAdd(dishId: string) {
    setLoading(true);
    setMsg(null);
    try {
      const addRes = await fetch("/api/cart/items", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          dish_id: dishId,
          quantity: Math.max(1, Number(qty) || 1),
          replace: true,
        }),
      });
      const addJson = (await addRes.json()) as { error?: { message?: string } };
      if (!addRes.ok) {
        setMsg(addJson.error?.message ?? "Could not add dish.");
        return;
      }
      await onCartUpdated();

      const prevRes = await fetch("/api/orders/preview", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({}),
      });
      const prevJson = (await prevRes.json()) as {
        data?: Record<string, unknown>;
        error?: { message?: string };
      };
      if (prevRes.ok && prevJson.data) {
        onPreviewReady(prevJson.data);
      } else {
        setMsg(prevJson.error?.message ?? "Added to cart. Click Preview in cart panel.");
      }
    } catch {
      setMsg("Network error adding dish.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <section
      aria-label="Quick Order fallback"
      className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs"
    >
      <h2 className="text-sm font-semibold text-slate-900">Quick Order (No LLM)</h2>
      <p className="mt-1 text-xs text-slate-600">
        Uses the exact same safety rules directly without consuming AI quota.
      </p>

      <form onSubmit={handleSearch} className="mt-3 grid grid-cols-2 gap-2">
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Dish or cuisine"
          aria-label="Dish or cuisine"
          className="col-span-2 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900 focus:border-teal-700 focus:outline-none"
        />
        <input
          type="number"
          min={50}
          max={5000}
          value={maxPrice}
          onChange={(e) => setMaxPrice(e.target.value)}
          placeholder="Max ₹"
          aria-label="Maximum price"
          className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900 focus:border-teal-700 focus:outline-none"
        />
        <select
          value={minSpice}
          onChange={(e) => setMinSpice(e.target.value)}
          aria-label="Minimum spice level"
          className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 focus:border-teal-700 focus:outline-none"
        >
          <option value="1">Any spice</option>
          <option value="3">Medium+ (3+)</option>
          <option value="4">Spicy (4+)</option>
        </select>
        <input
          type="number"
          min={1}
          max={10}
          value={qty}
          onChange={(e) => setQty(e.target.value)}
          aria-label="Quantity"
          className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900 focus:border-teal-700 focus:outline-none"
        />
        <button
          type="submit"
          disabled={loading}
          className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
        >
          {loading ? "Searching..." : "Find safe food"}
        </button>
      </form>

      {msg && <p className="mt-2 text-xs text-slate-700">{msg}</p>}

      {results.length > 0 && (
        <ul className="mt-3 space-y-2">
          {results.map((r) => (
            <li
              key={r.dishId}
              className="flex items-center justify-between gap-2 rounded-lg border border-slate-100 bg-slate-50 p-2 text-xs"
            >
              <div className="min-w-0">
                <p className="truncate font-medium text-slate-900">{r.dishName}</p>
                <p className="truncate text-[11px] text-slate-600">
                  {r.restaurantName} · ₹{r.price} · {r.etaMinutes}m
                </p>
              </div>
              <button
                type="button"
                disabled={loading}
                onClick={() => handleQuickAdd(r.dishId)}
                className="shrink-0 rounded bg-teal-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
              >
                Add & preview
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
