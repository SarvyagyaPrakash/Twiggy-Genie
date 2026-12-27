"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { AppHeader } from "@/components/AppHeader";
import { EditorialSelect } from "@/components/EditorialSelect";
import { DIETS, KNOWN_ALLERGENS, SERVED_CITIES } from "@/server/contracts/safety";

export default function SignupPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [city, setCity] = useState<string>("Bengaluru");
  const [diet, setDiet] = useState<string>("veg");
  const [allergens, setAllergens] = useState<string[]>([]);
  const [budget, setBudget] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function toggleAllergen(item: string) {
    setAllergens((prev) =>
      prev.includes(item) ? prev.filter((a) => a !== item) : [...prev, item]
    );
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);

    try {
      const res = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          password,
          name: name.trim() || undefined,
          city,
          diet,
          allergens,
          default_budget: budget.trim() ? Number(budget) : null,
        }),
      });
      const json = (await res.json()) as { error?: { message?: string } };
      if (!res.ok) {
        setError(json.error?.message ?? "Signup failed.");
        return;
      }
      router.push("/profile");
    } catch {
      setError("Network error while signing up.");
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
      <main className="ed-enter mx-auto max-w-lg px-4 py-8 sm:px-6 sm:py-10">
        <div className="ed-card p-6 sm:p-8">
          <p className="ed-mono text-[11px] font-bold tracking-[0.12em] text-[#B62219] uppercase">
            SAFETABLE ONBOARDING
          </p>
          <h1 className="ed-serif mt-2 text-3xl leading-none font-black text-[#2A1E17] italic">
            Create your SafeTable account
          </h1>
          <p className="mt-2 text-sm text-[#4E3B30]">
            Your diet and allergen settings are enforced on every search, cart add, and order.
          </p>

          {error && (
            <div
              role="alert"
              className="mt-4 rounded-[12px] border-[1.5px] border-[#2A1E17] bg-[#DC2F24] px-4 py-3 text-sm font-medium text-white"
            >
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label
                htmlFor="name"
                className="ed-mono block text-xs font-bold tracking-wider text-[#2A1E17] uppercase"
              >
                Full name
              </label>
              <input
                id="name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="mt-1.5 w-full rounded-[12px] border-[1.5px] border-[#2A1E17] bg-[#FAF5E6] px-3.5 py-2.5 text-sm text-[#2A1E17] focus:bg-white focus:outline-none"
                placeholder="Aarav Sharma"
              />
            </div>

            <div>
              <label
                htmlFor="email"
                className="ed-mono block text-xs font-bold tracking-wider text-[#2A1E17] uppercase"
              >
                Email
              </label>
              <input
                id="email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1.5 w-full rounded-[12px] border-[1.5px] border-[#2A1E17] bg-[#FAF5E6] px-3.5 py-2.5 text-sm text-[#2A1E17] focus:bg-white focus:outline-none"
                placeholder="you@example.com"
              />
            </div>

            <div>
              <label
                htmlFor="password"
                className="ed-mono block text-xs font-bold tracking-wider text-[#2A1E17] uppercase"
              >
                Password (min 8 characters)
              </label>
              <input
                id="password"
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-1.5 w-full rounded-[12px] border-[1.5px] border-[#2A1E17] bg-[#FAF5E6] px-3.5 py-2.5 text-sm text-[#2A1E17] focus:bg-white focus:outline-none"
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="city"
                  className="ed-mono block text-xs font-bold tracking-wider text-[#2A1E17] uppercase"
                >
                  City
                </label>
                <EditorialSelect
                  id="city"
                  value={city}
                  onChange={setCity}
                  options={SERVED_CITIES.map((c) => ({ value: c, label: c }))}
                />
              </div>

              <div>
                <label
                  htmlFor="diet"
                  className="ed-mono block text-xs font-bold tracking-wider text-[#2A1E17] uppercase"
                >
                  Diet
                </label>
                <EditorialSelect
                  id="diet"
                  value={diet}
                  onChange={setDiet}
                  capitalize
                  options={DIETS.map((d) => ({ value: d, label: d }))}
                />
              </div>
            </div>

            <fieldset>
              <legend className="ed-mono text-xs font-bold tracking-wider text-[#2A1E17] uppercase">
                Allergens
              </legend>
              <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
                {KNOWN_ALLERGENS.map((item) => {
                  const checked = allergens.includes(item);
                  return (
                    <label
                      key={item}
                      className={`ed-mono flex cursor-pointer items-center gap-2 rounded-[10px] border-[1.5px] border-[#2A1E17] px-3 py-2 text-xs font-bold transition ${
                        checked
                          ? "bg-[#DC2F24] text-white"
                          : "bg-[#FAF5E6] text-[#2A1E17] hover:bg-white"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleAllergen(item)}
                        className="accent-[#2A1E17]"
                      />
                      <span>{item}</span>
                    </label>
                  );
                })}
              </div>
            </fieldset>

            <div>
              <label
                htmlFor="budget"
                className="ed-mono block text-xs font-bold tracking-wider text-[#2A1E17] uppercase"
              >
                Default order budget (₹, optional)
              </label>
              <input
                id="budget"
                type="number"
                min={1}
                value={budget}
                onChange={(e) => setBudget(e.target.value)}
                className="mt-1.5 w-full rounded-[12px] border-[1.5px] border-[#2A1E17] bg-[#FAF5E6] px-3.5 py-2.5 text-sm text-[#2A1E17] focus:bg-white focus:outline-none"
                placeholder="500"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="min-h-[46px] w-full rounded-full border-[1.5px] border-[#2A1E17] bg-[#2A1E17] px-5 py-2.5 text-sm font-semibold text-[#FAF5E6] shadow-[3px_3px_0_#2A1E17] transition hover:-translate-y-0.5 hover:bg-[#3C2B22] active:scale-[0.98] disabled:opacity-60"
            >
              {submitting ? "Creating account..." : "Sign up"}
            </button>
          </form>

          <p className="mt-5 text-center text-sm text-[#4E3B30]">
            Already have an account?{" "}
            <Link href="/login" className="font-bold text-[#B62219] underline underline-offset-2">
              Log in
            </Link>
          </p>
        </div>
      </main>
    </div>
  );
}
