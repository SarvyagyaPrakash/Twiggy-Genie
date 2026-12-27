"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { AppHeader } from "@/components/AppHeader";
import { EditorialSelect } from "@/components/EditorialSelect";
import { DIETS, KNOWN_ALLERGENS, SERVED_CITIES } from "@/server/contracts/safety";

export default function TryGuestPage() {
  const router = useRouter();
  const [city, setCity] = useState<string>("Bengaluru");
  const [diet, setDiet] = useState<string>("veg");
  const [allergens, setAllergens] = useState<string[]>([]);
  const [name, setName] = useState<string>("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  function toggleAllergen(item: string) {
    setAllergens((prev) =>
      prev.includes(item) ? prev.filter((x) => x !== item) : [...prev, item]
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/try", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ city, diet, allergens, name: name.trim() || undefined }),
      });
      const data = (await res.json()) as { error?: { message?: string } };
      if (!res.ok) {
        setError(data.error?.message ?? "Could not start guest session.");
        return;
      }
      router.push("/genie");
      router.refresh();
    } catch {
      setError("Network error starting guest session.");
    } finally {
      setSubmitting(false);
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
      <main className="ed-enter mx-auto max-w-xl px-4 py-8 sm:py-12">
        <div className="ed-card p-6 sm:p-8">
          <p className="ed-mono text-[11px] font-bold tracking-[0.12em] text-[#B62219] uppercase">
            20-SECOND GUEST ACCESS · NO SIGNUP
          </p>
          <h1 className="ed-serif mt-2 text-3xl leading-none font-black text-[#2A1E17] italic sm:text-4xl">
            Try Twiggy Genie as a guest
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-[#4E3B30]">
            Pick your city, diet, and allergens to start ordering in 20 seconds without signing up.
            Guest sessions have a lower daily message cap.{" "}
            <Link href="/signup" className="font-bold text-[#B62219] underline underline-offset-2">
              Sign up
            </Link>{" "}
            or{" "}
            <Link href="/login" className="font-bold text-[#B62219] underline underline-offset-2">
              log in
            </Link>{" "}
            to keep your history.
          </p>

          <form onSubmit={handleSubmit} className="mt-6 space-y-5">
            <div>
              <label
                htmlFor="guest-name"
                className="ed-mono block text-xs font-bold tracking-wider text-[#2A1E17] uppercase"
              >
                Display name (optional)
              </label>
              <input
                id="guest-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Guest"
                className="mt-1.5 w-full rounded-[12px] border-[1.5px] border-[#2A1E17] bg-[#FAF5E6] px-3.5 py-2.5 text-sm text-[#2A1E17] placeholder:text-[#4E3B30]/70 focus:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2A1E17]"
              />
            </div>

            <div>
              <label
                htmlFor="guest-city"
                className="ed-mono block text-xs font-bold tracking-wider text-[#2A1E17] uppercase"
              >
                City
              </label>
              <EditorialSelect
                id="guest-city"
                value={city}
                onChange={setCity}
                options={SERVED_CITIES.map((c) => ({ value: c, label: c }))}
              />
            </div>

            <div>
              <span className="ed-mono block text-xs font-bold tracking-wider text-[#2A1E17] uppercase">
                Diet
              </span>
              <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                {DIETS.map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setDiet(d)}
                    className={`min-h-[42px] rounded-[12px] border-[1.5px] border-[#2A1E17] px-3 py-2 text-sm font-bold capitalize transition active:scale-[0.97] ${
                      diet === d
                        ? "bg-[#F9C623] text-[#2A1E17] shadow-[2px_2px_0_#2A1E17]"
                        : "bg-[#FAF5E6] text-[#4E3B30] hover:bg-white"
                    }`}
                  >
                    {d}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <span className="ed-mono block text-xs font-bold tracking-wider text-[#2A1E17] uppercase">
                Allergens
              </span>
              <div className="mt-2 flex flex-wrap gap-2">
                {KNOWN_ALLERGENS.map((item) => {
                  const active = allergens.includes(item);
                  return (
                    <button
                      key={item}
                      type="button"
                      onClick={() => toggleAllergen(item)}
                      className={`ed-mono min-h-[36px] rounded-full border-[1.5px] border-[#2A1E17] px-3.5 py-1 text-xs font-bold transition active:scale-[0.96] ${
                        active
                          ? "bg-[#DC2F24] text-white shadow-[2px_2px_0_#2A1E17]"
                          : "bg-[#FAF5E6] text-[#2A1E17] hover:bg-white"
                      }`}
                    >
                      {item}
                    </button>
                  );
                })}
              </div>
            </div>

            {error && (
              <p
                role="alert"
                className="rounded-[12px] border-[1.5px] border-[#2A1E17] bg-[#DC2F24] px-3.5 py-2.5 text-sm font-medium text-white"
              >
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="min-h-[46px] w-full rounded-full border-[1.5px] border-[#2A1E17] bg-[#2A1E17] px-5 py-2.5 text-sm font-semibold text-[#FAF5E6] shadow-[3px_3px_0_#2A1E17] transition hover:-translate-y-0.5 hover:bg-[#3C2B22] active:scale-[0.98] disabled:opacity-50"
            >
              {submitting ? "Starting session..." : "Start guest session"}
            </button>
          </form>
        </div>
      </main>
    </div>
  );
}
