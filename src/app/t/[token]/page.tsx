"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { BrandLogo } from "@/components/BrandLogo";
import { KNOWN_ALLERGENS, type Diet } from "@/server/contracts/safety";

interface TableMemberView {
  id: string;
  display_name: string;
  diet: Diet;
  allergens: string[];
  kind: string;
  item_count: number;
  subtotal: number;
}

interface TableItemView {
  id: string;
  dish_id: string;
  name: string;
  price: number;
  quantity: number;
  line_total: number;
  eater_id: string | null;
  eater_name: string;
  safe: boolean;
  conflict_reason: string | null;
}

interface TableConflictView {
  cart_item_id: string;
  dish_id: string;
  dish_name: string;
  eater_id: string | null;
  eater_name: string;
  code: string;
  message: string;
}

interface MenuDishView {
  id: string;
  name: string;
  veg_type: string;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
  safe: boolean;
  safety_reason: string;
}

interface GuestTableData {
  table_id: string;
  status: string;
  expires_at: string;
  max_members: number;
  max_items_per_member: number;
  restaurant: {
    id: string;
    name: string;
    city: string;
    cuisine: string;
    open_hours: string;
    is_open: boolean;
  } | null;
  current_member: TableMemberView | null;
  members: TableMemberView[];
  waiting_members: string[];
  items: TableItemView[];
  total: number;
  conflicts: TableConflictView[];
  menu: MenuDishView[];
}

const DIETS: readonly Diet[] = ["veg", "jain", "eggetarian", "nonveg"];

export default function GuestTablePage() {
  const params = useParams<{ token: string }>();
  const token = String(params?.token ?? "");

  const [loading, setLoading] = useState(true);
  const [fatalError, setFatalError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [table, setTable] = useState<GuestTableData | null>(null);

  const [displayName, setDisplayName] = useState("");
  const [diet, setDiet] = useState<Diet>("veg");
  const [allergens, setAllergens] = useState<string[]>([]);
  const [editingProfile, setEditingProfile] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!token) return;
    let active = true;
    async function poll() {
      try {
        const res = await fetch(`/api/t/${encodeURIComponent(token)}`);
        const json = (await res.json()) as {
          data?: GuestTableData;
          error?: { code?: string; message?: string };
        };
        if (!active) return;
        if (!res.ok || !json.data) {
          setFatalError(json.error?.message ?? "This group table is unavailable.");
          setTable(null);
          return;
        }
        setTable(json.data);
        setFatalError(null);
        if (json.data.current_member && !editingProfile) {
          setDisplayName(json.data.current_member.display_name);
          setDiet(json.data.current_member.diet);
          setAllergens(json.data.current_member.allergens);
        }
      } catch {
        if (active) setActionError("Could not refresh table. Check your connection.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void poll();
    const timer = setInterval(() => {
      if (!fatalError) {
        void poll();
      }
    }, 4000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [token, editingProfile, fatalError]);

  function toggleAllergen(item: string) {
    setAllergens((prev) =>
      prev.includes(item) ? prev.filter((x) => x !== item) : [...prev, item]
    );
  }

  async function handleJoinSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!displayName.trim() || busy) return;
    setBusy(true);
    setActionError(null);
    try {
      const res = await fetch(`/api/t/${encodeURIComponent(token)}/join`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          display_name: displayName.trim(),
          diet,
          allergens,
        }),
      });
      const json = (await res.json()) as {
        data?: GuestTableData;
        error?: { message?: string };
      };
      if (!res.ok || !json.data) {
        setActionError(json.error?.message ?? "Could not join this table.");
        return;
      }
      setTable(json.data);
      setEditingProfile(false);
    } catch {
      setActionError("Network error while saving your preferences.");
    } finally {
      setBusy(false);
    }
  }

  async function handleAddDish(dishId: string) {
    setBusy(true);
    setActionError(null);
    try {
      const res = await fetch(`/api/t/${encodeURIComponent(token)}/items`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ dish_id: dishId, quantity: 1 }),
      });
      const json = (await res.json()) as {
        data?: GuestTableData;
        error?: { message?: string };
      };
      if (!res.ok || !json.data) {
        setActionError(json.error?.message ?? "Could not add dish.");
        return;
      }
      setTable(json.data);
    } catch {
      setActionError("Network error while adding dish.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSetItemQty(itemId: string, quantity: number) {
    setBusy(true);
    setActionError(null);
    try {
      const res = await fetch(`/api/t/${encodeURIComponent(token)}/items`, {
        method: quantity <= 0 ? "DELETE" : "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(quantity <= 0 ? { item_id: itemId } : { item_id: itemId, quantity }),
      });
      const json = (await res.json()) as {
        data?: GuestTableData;
        error?: { message?: string };
      };
      if (!res.ok || !json.data) {
        setActionError(json.error?.message ?? "Could not update item.");
        return;
      }
      setTable(json.data);
    } catch {
      setActionError("Network error while updating item.");
    } finally {
      setBusy(false);
    }
  }

  const joined = Boolean(table?.current_member);
  const myItems = table?.items.filter((i) => i.eater_id === table.current_member?.id) ?? [];
  const otherItems = table?.items.filter((i) => i.eater_id !== table.current_member?.id) ?? [];

  return (
    <div className="ed-shell min-h-screen">
      <header className="sticky top-0 z-40 border-b-[1.5px] border-[#2A1E17] bg-[#F9C623]">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex flex-wrap items-center gap-2.5">
            <Link href="/" className="flex items-center gap-2">
              <BrandLogo size={60} />
              <span className="ed-serif text-lg font-black text-[#2A1E17] italic">
                Twiggy Genie
              </span>
            </Link>
            <span className="ed-mono rounded-full border border-[#2A1E17] bg-[#FAF5E6] px-2.5 py-0.5 text-[10px] font-bold text-[#2A1E17] uppercase">
              Group Table · Guest View
            </span>
          </div>
          {table?.restaurant && (
            <span className="ed-mono text-xs font-bold text-[#2A1E17]">
              {table.restaurant.name} ({table.restaurant.city}) · {table.members.length}/
              {table.max_members} joined
            </span>
          )}
        </div>
      </header>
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

      <main className="ed-enter mx-auto max-w-6xl px-4 py-6 sm:px-6">
        {loading ? (
          <div className="ed-card p-6 text-sm text-[#4E3B30]">Loading group table...</div>
        ) : fatalError || !table ? (
          <div className="ed-card p-8 text-center">
            <h1 className="ed-serif text-2xl font-black text-[#2A1E17] italic">
              Group table unavailable
            </h1>
            <p className="mt-2 text-sm font-medium text-[#B62219]">
              {fatalError ?? "Table link is invalid."}
            </p>
            <Link
              href="/"
              className="mt-5 inline-flex min-h-[42px] items-center rounded-full border-[1.5px] border-[#2A1E17] bg-[#2A1E17] px-5 text-xs font-bold text-[#FAF5E6]"
            >
              Back to Twiggy Genie
            </Link>
          </div>
        ) : (
          <div className="space-y-5">
            <section className="ed-card p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="ed-mono text-[10px] font-bold tracking-wider text-[#B62219] uppercase">
                    HOSTED GROUP TABLE
                  </p>
                  <h1 className="ed-serif mt-1 text-2xl font-black text-[#2A1E17] italic sm:text-3xl">
                    {table.restaurant?.name ?? "Group Order"}
                  </h1>
                  <p className="ed-mono mt-1 text-xs text-[#4E3B30]">
                    {table.restaurant?.cuisine} · {table.restaurant?.city} · Open{" "}
                    {table.restaurant?.open_hours}. The host previews and places the final order.
                  </p>
                </div>
                {joined && !editingProfile && (
                  <button
                    type="button"
                    onClick={() => setEditingProfile(true)}
                    className="rounded-full border-[1.5px] border-[#2A1E17] bg-[#FAF5E6] px-4 py-1.5 text-xs font-bold text-[#2A1E17] transition hover:bg-[#F9C623]"
                  >
                    Edit my diet / allergies
                  </button>
                )}
              </div>
            </section>

            {actionError && (
              <div
                role="alert"
                className="rounded-[12px] border-[1.5px] border-[#2A1E17] bg-[#DC2F24] px-4 py-2.5 text-xs font-bold text-white"
              >
                {actionError}
              </div>
            )}

            {table.conflicts.length > 0 && (
              <div
                role="alert"
                className="rounded-[14px] border-[1.5px] border-[#2A1E17] bg-[#DC2F24] p-4 text-xs text-white shadow-[3px_3px_0_#2A1E17]"
              >
                <p className="font-bold">Table safety conflicts detected</p>
                <ul className="mt-1.5 list-disc space-y-1 pl-4">
                  {table.conflicts.map((c) => (
                    <li key={c.cart_item_id}>
                      <strong>{c.dish_name}</strong> ({c.eater_name}): {c.message}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {(!joined || editingProfile) && (
              <form
                onSubmit={(e) => void handleJoinSubmit(e)}
                className="ed-card bg-[#F9C623] p-5 sm:p-6"
              >
                <h2 className="ed-serif text-xl font-black text-[#2A1E17] italic">
                  {joined ? "Update your dietary rules" : "Join this table (no account needed)"}
                </h2>
                <p className="mt-1 text-xs font-medium text-[#4E3B30]">
                  Your diet and allergies mark safe vs blocked dishes for you and warn the table on
                  shared items.
                </p>

                <div className="mt-4 grid gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="guest-name"
                      className="ed-mono block text-xs font-bold text-[#2A1E17] uppercase"
                    >
                      Your name
                    </label>
                    <input
                      id="guest-name"
                      type="text"
                      required
                      maxLength={60}
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="e.g. Aarav"
                      className="mt-1 w-full rounded-[12px] border-[1.5px] border-[#2A1E17] bg-[#FAF5E6] px-3 py-2 text-sm text-[#2A1E17]"
                    />
                  </div>

                  <div>
                    <span className="ed-mono block text-xs font-bold text-[#2A1E17] uppercase">
                      Diet
                    </span>
                    <div className="mt-1 flex flex-wrap gap-1.5">
                      {DIETS.map((d) => (
                        <button
                          key={d}
                          type="button"
                          onClick={() => setDiet(d)}
                          className={`rounded-full border-[1.5px] border-[#2A1E17] px-3 py-1.5 text-xs font-bold capitalize ${
                            diet === d
                              ? "bg-[#2A1E17] text-[#FAF5E6]"
                              : "bg-[#FAF5E6] text-[#2A1E17]"
                          }`}
                        >
                          {d}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="mt-4">
                  <span className="ed-mono block text-xs font-bold text-[#2A1E17] uppercase">
                    Allergens to block
                  </span>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {KNOWN_ALLERGENS.map((a) => {
                      const active = allergens.includes(a);
                      return (
                        <button
                          key={a}
                          type="button"
                          onClick={() => toggleAllergen(a)}
                          className={`ed-mono rounded-full border-[1.5px] border-[#2A1E17] px-3 py-1 text-xs font-bold ${
                            active ? "bg-[#DC2F24] text-white" : "bg-[#FAF5E6] text-[#2A1E17]"
                          }`}
                        >
                          {a}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="mt-4 flex gap-2">
                  <button
                    type="submit"
                    disabled={busy || !displayName.trim()}
                    className="rounded-full border-[1.5px] border-[#2A1E17] bg-[#2A1E17] px-5 py-2 text-xs font-bold text-[#FAF5E6] disabled:opacity-50"
                  >
                    {busy ? "Saving..." : joined ? "Save restrictions" : "Join table"}
                  </button>
                  {joined && (
                    <button
                      type="button"
                      onClick={() => setEditingProfile(false)}
                      className="rounded-full border-[1.5px] border-[#2A1E17] bg-[#FAF5E6] px-4 py-2 text-xs font-bold text-[#2A1E17]"
                    >
                      Cancel
                    </button>
                  )}
                </div>
              </form>
            )}

            <div className="grid gap-5 lg:grid-cols-12">
              <section className="space-y-3 lg:col-span-8">
                <div className="ed-card p-5">
                  <h2 className="ed-serif text-lg font-black text-[#2A1E17] italic">
                    Menu checked for {table.current_member?.display_name ?? "you"}
                  </h2>
                  <div className="mt-4 grid gap-3 sm:grid-cols-2">
                    {table.menu.map((dish) => (
                      <div
                        key={dish.id}
                        className={`flex flex-col justify-between rounded-[12px] border-[1.5px] border-[#2A1E17] p-3.5 ${
                          !joined || dish.safe ? "bg-[#FAF5E6]" : "bg-[#FFE9E7]"
                        }`}
                      >
                        <div>
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-sm font-bold text-[#2A1E17]">{dish.name}</p>
                            <span className="ed-mono shrink-0 text-xs font-bold text-[#2A1E17]">
                              ₹{dish.price}
                            </span>
                          </div>
                          <p className="ed-mono mt-1 text-[11px] text-[#4E3B30]">
                            {dish.veg_type}
                            {dish.jain_friendly ? " · Jain" : ""} · Spice {dish.spice_level}/5
                            {dish.allergens.length > 0
                              ? ` · Contains: ${dish.allergens.join(", ")}`
                              : ""}
                          </p>
                          {joined && (
                            <p
                              className={`ed-mono mt-2 inline-block rounded-full border border-[#2A1E17] px-2 py-0.5 text-[10px] font-bold ${
                                dish.safe
                                  ? "bg-[#3FA688] text-[#10261F]"
                                  : "bg-[#DC2F24] text-white"
                              }`}
                            >
                              {dish.safe ? "Safe for you" : dish.safety_reason}
                            </p>
                          )}
                        </div>
                        <button
                          type="button"
                          disabled={!joined || !dish.safe || busy}
                          onClick={() => void handleAddDish(dish.id)}
                          className="mt-3 w-full rounded-full border-[1.5px] border-[#2A1E17] bg-[#2A1E17] px-3 py-1.5 text-xs font-bold text-[#FAF5E6] transition hover:bg-[#3C2B22] disabled:cursor-not-allowed disabled:bg-[#E5DEC9] disabled:text-[#4E3B30]"
                        >
                          {!joined ? "Join first" : dish.safe ? "Add my item" : "Blocked"}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </section>

              <aside className="space-y-4 lg:col-span-4">
                <div className="ed-card p-4">
                  <h2 className="ed-serif text-base font-black text-[#2A1E17] italic">
                    Your items ({myItems.reduce((s, i) => s + i.quantity, 0)}/
                    {table.max_items_per_member})
                  </h2>
                  {myItems.length === 0 ? (
                    <p className="mt-2 text-xs text-[#4E3B30]">
                      {joined ? "Pick safe dishes from the menu." : "Join the table to add dishes."}
                    </p>
                  ) : (
                    <ul className="mt-3 space-y-2">
                      {myItems.map((it) => (
                        <li
                          key={it.id}
                          className="flex items-center justify-between gap-2 rounded-[10px] border border-[#2A1E17] bg-[#FAF5E6] p-2.5 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-bold text-[#2A1E17]">{it.name}</p>
                            <p className="ed-mono text-[11px] text-[#4E3B30]">₹{it.line_total}</p>
                          </div>
                          <div className="flex shrink-0 items-center gap-1">
                            <button
                              type="button"
                              disabled={busy}
                              aria-label={`Decrease ${it.name}`}
                              onClick={() => void handleSetItemQty(it.id, it.quantity - 1)}
                              className="h-7 w-7 rounded-full border border-[#2A1E17] bg-white font-bold"
                            >
                              -
                            </button>
                            <span className="ed-mono w-5 text-center font-bold">{it.quantity}</span>
                            <button
                              type="button"
                              disabled={busy}
                              aria-label={`Increase ${it.name}`}
                              onClick={() => void handleSetItemQty(it.id, it.quantity + 1)}
                              className="h-7 w-7 rounded-full border border-[#2A1E17] bg-white font-bold"
                            >
                              +
                            </button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="ed-card p-4">
                  <h2 className="ed-serif text-base font-black text-[#2A1E17] italic">
                    Table ({table.members.length} members)
                  </h2>
                  <ul className="mt-2.5 space-y-1.5 text-xs">
                    {table.members.map((m) => (
                      <li key={m.id} className="flex items-center justify-between gap-2">
                        <span className="font-medium text-[#2A1E17]">
                          {m.display_name} ({m.diet}
                          {m.allergens.length > 0 ? `, no ${m.allergens.join("/")}` : ""})
                        </span>
                        <span className="ed-mono text-[11px] text-[#4E3B30]">
                          {m.item_count === 0 ? "Waiting" : `${m.item_count} items`}
                        </span>
                      </li>
                    ))}
                  </ul>

                  {otherItems.length > 0 && (
                    <div className="mt-3 border-t border-[#2A1E17]/15 pt-2.5">
                      <p className="ed-mono text-[10px] font-bold text-[#9E1C14] uppercase">
                        Other table items
                      </p>
                      <ul className="mt-1.5 space-y-1 text-xs text-[#2A1E17]">
                        {otherItems.map((it) => (
                          <li key={it.id} className="flex justify-between gap-2">
                            <span>
                              {it.quantity} × {it.name} ({it.eater_name})
                            </span>
                            <span className="ed-mono font-bold">₹{it.line_total}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  <div className="ed-mono mt-3 border-t border-[#2A1E17]/15 pt-2.5 text-xs font-bold text-[#2A1E17]">
                    Table total: ₹{table.total}
                  </div>
                </div>
              </aside>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
