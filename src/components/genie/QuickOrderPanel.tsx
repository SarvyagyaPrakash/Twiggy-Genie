"use client";

import { useState } from "react";
import { EditorialSelect } from "@/components/EditorialSelect";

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
    <section aria-label="Quick Order fallback" className="ed-card p-4">
      <h2 className="ed-serif text-base font-black text-[#2A1E17] italic">Quick Order (No LLM)</h2>
      <p className="mt-1 text-xs text-[#4E3B30]">
        Uses the exact same safety rules directly without consuming AI quota.
      </p>

      <form onSubmit={handleSearch} className="mt-3 grid grid-cols-2 gap-2">
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Dish or cuisine"
          aria-label="Dish or cuisine"
          className="col-span-2 rounded-[10px] border-[1.5px] border-[#2A1E17] bg-[#FAF5E6] px-2.5 py-1.5 text-xs text-[#2A1E17] focus:bg-white focus:outline-none"
        />
        <input
          type="number"
          min={50}
          max={5000}
          value={maxPrice}
          onChange={(e) => setMaxPrice(e.target.value)}
          placeholder="Max ₹"
          aria-label="Maximum price"
          className="rounded-[10px] border-[1.5px] border-[#2A1E17] bg-[#FAF5E6] px-2.5 py-1.5 text-xs text-[#2A1E17] focus:bg-white focus:outline-none"
        />
        <EditorialSelect
          compact
          ariaLabel="Minimum spice level"
          value={minSpice}
          onChange={setMinSpice}
          options={[
            { value: "1", label: "Any spice" },
            { value: "3", label: "Medium+ (3+)" },
            { value: "4", label: "Spicy (4+)" },
          ]}
        />
        <input
          type="number"
          min={1}
          max={10}
          value={qty}
          onChange={(e) => setQty(e.target.value)}
          aria-label="Quantity"
          className="rounded-[10px] border-[1.5px] border-[#2A1E17] bg-[#FAF5E6] px-2.5 py-1.5 text-xs text-[#2A1E17] focus:bg-white focus:outline-none"
        />
        <button
          type="submit"
          disabled={loading}
          className="rounded-full border-[1.5px] border-[#2A1E17] bg-[#2A1E17] px-3 py-1.5 text-xs font-bold text-[#FAF5E6] hover:bg-[#3C2B22] disabled:opacity-50"
        >
          {loading ? "Searching..." : "Find safe food"}
        </button>
      </form>

      {msg && <p className="mt-2 text-xs font-medium text-[#B62219]">{msg}</p>}

      {results.length > 0 && (
        <ul className="mt-3 space-y-2">
          {results.map((r) => (
            <li
              key={r.dishId}
              className="flex items-center justify-between gap-2 rounded-[10px] border border-[#2A1E17] bg-[#FAF5E6] p-2 text-xs"
            >
              <div className="min-w-0">
                <p className="truncate font-bold text-[#2A1E17]">{r.dishName}</p>
                <p className="ed-mono truncate text-[11px] text-[#4E3B30]">
                  {r.restaurantName} · ₹{r.price} · {r.etaMinutes}m
                </p>
              </div>
              <button
                type="button"
                disabled={loading}
                onClick={() => handleQuickAdd(r.dishId)}
                className="shrink-0 rounded-full border border-[#2A1E17] bg-[#F9C623] px-2.5 py-1 text-[11px] font-bold text-[#2A1E17] hover:bg-[#fbd14b] disabled:opacity-50"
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
