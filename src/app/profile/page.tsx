"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { AppHeader } from "@/components/AppHeader";
import { EditorialSelect } from "@/components/EditorialSelect";
import { DIETS, KNOWN_ALLERGENS, SERVED_CITIES } from "@/server/contracts/safety";

interface ProfileData {
  name: string;
  city: string;
  address_line: string;
  lat: number | null;
  lng: number | null;
  diet: string;
  allergens: string[];
  default_budget: number | null;
}

export default function ProfilePage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [unauthenticated, setUnauthenticated] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [city, setCity] = useState("Bengaluru");
  const [addressLine, setAddressLine] = useState("");
  const [lat, setLat] = useState("");
  const [lng, setLng] = useState("");
  const [diet, setDiet] = useState("veg");
  const [allergens, setAllergens] = useState<string[]>([]);
  const [budget, setBudget] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const res = await fetch("/api/profile");
        if (res.status === 401) {
          if (active) setUnauthenticated(true);
          return;
        }
        const json = (await res.json()) as { data?: ProfileData; error?: { message?: string } };
        if (!res.ok || !json.data) {
          if (active) setError(json.error?.message ?? "Failed to load profile.");
          return;
        }
        if (active) {
          setName(json.data.name);
          setCity(json.data.city);
          setAddressLine(json.data.address_line);
          setLat(json.data.lat != null ? String(json.data.lat) : "");
          setLng(json.data.lng != null ? String(json.data.lng) : "");
          setDiet(json.data.diet);
          setAllergens(json.data.allergens);
          setBudget(json.data.default_budget != null ? String(json.data.default_budget) : "");
        }
      } catch {
        if (active) setError("Network error while loading profile.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, []);

  function toggleAllergen(item: string) {
    setAllergens((prev) =>
      prev.includes(item) ? prev.filter((a) => a !== item) : [...prev, item]
    );
  }

  function handleUseMyLocation() {
    if (!navigator.geolocation) {
      setError("Geolocation is not supported by your browser.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLat(pos.coords.latitude.toFixed(5));
        setLng(pos.coords.longitude.toFixed(5));
        setError(null);
      },
      () => {
        setError("Could not read your location. You can enter coordinates manually.");
      }
    );
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSavedMsg(null);

    try {
      const res = await fetch("/api/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          city,
          address_line: addressLine,
          lat: lat.trim() ? Number(lat) : null,
          lng: lng.trim() ? Number(lng) : null,
          diet,
          allergens,
          default_budget: budget.trim() ? Number(budget) : null,
        }),
      });
      const json = (await res.json()) as { error?: { message?: string } };
      if (!res.ok) {
        setError(json.error?.message ?? "Failed to update profile.");
        return;
      }
      setSavedMsg("Profile saved.");
    } catch {
      setError("Network error while saving profile.");
    } finally {
      setSaving(false);
    }
  }

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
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
      <main className="ed-enter mx-auto max-w-xl px-4 py-8 sm:px-6 sm:py-10">
        {loading ? (
          <div className="ed-card p-6 text-sm text-[#4E3B30]">Loading profile...</div>
        ) : unauthenticated ? (
          <div className="ed-card p-8 text-center">
            <p className="ed-mono text-[11px] font-bold tracking-[0.12em] text-[#B62219] uppercase">
              AUTHENTICATION
            </p>
            <h1 className="ed-serif mt-2 text-3xl font-black text-[#2A1E17] italic">
              Sign in required
            </h1>
            <p className="mt-2 text-sm text-[#4E3B30]">
              Please log in or create an account to view and edit your SafeTable profile.
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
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
        ) : (
          <div className="ed-card p-6 sm:p-8">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#2A1E17]/15 pb-4">
              <div>
                <p className="ed-mono text-[11px] font-bold tracking-[0.12em] text-[#B62219] uppercase">
                  SERVER-ENFORCED RULES
                </p>
                <h1 className="ed-serif mt-1 text-3xl font-black text-[#2A1E17] italic">
                  Safety Profile
                </h1>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                className="rounded-full border-[1.5px] border-[#2A1E17] bg-[#FAF5E6] px-4 py-1.5 text-xs font-bold text-[#2A1E17] transition hover:bg-[#DC2F24] hover:text-white"
              >
                Log out
              </button>
            </div>

            {error && (
              <div
                role="alert"
                className="mt-4 rounded-[12px] border-[1.5px] border-[#2A1E17] bg-[#DC2F24] px-4 py-3 text-sm font-medium text-white"
              >
                {error}
              </div>
            )}

            {savedMsg && (
              <div
                role="status"
                className="mt-4 rounded-[12px] border-[1.5px] border-[#2A1E17] bg-[#3FA688] px-4 py-3 text-sm font-bold text-[#10261F]"
              >
                {savedMsg}
              </div>
            )}

            <form onSubmit={handleSave} className="mt-6 space-y-4">
              <div>
                <label
                  htmlFor="name"
                  className="ed-mono block text-xs font-bold tracking-wider text-[#2A1E17] uppercase"
                >
                  Name
                </label>
                <input
                  id="name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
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

              <div>
                <label
                  htmlFor="address"
                  className="ed-mono block text-xs font-bold tracking-wider text-[#2A1E17] uppercase"
                >
                  Delivery address
                </label>
                <input
                  id="address"
                  type="text"
                  value={addressLine}
                  onChange={(e) => setAddressLine(e.target.value)}
                  className="mt-1.5 w-full rounded-[12px] border-[1.5px] border-[#2A1E17] bg-[#FAF5E6] px-3.5 py-2.5 text-sm text-[#2A1E17] focus:bg-white focus:outline-none"
                  placeholder="12 MG Road, Indiranagar"
                />
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <span className="ed-mono text-xs font-bold tracking-wider text-[#2A1E17] uppercase">
                    Coordinates (optional)
                  </span>
                  <button
                    type="button"
                    onClick={handleUseMyLocation}
                    className="ed-mono text-xs font-bold text-[#B62219] hover:underline"
                  >
                    Use my location
                  </button>
                </div>
                <div className="mt-1.5 grid grid-cols-2 gap-3">
                  <input
                    aria-label="Latitude"
                    type="number"
                    step="any"
                    value={lat}
                    onChange={(e) => setLat(e.target.value)}
                    placeholder="Latitude"
                    className="rounded-[12px] border-[1.5px] border-[#2A1E17] bg-[#FAF5E6] px-3.5 py-2.5 text-sm text-[#2A1E17] focus:bg-white focus:outline-none"
                  />
                  <input
                    aria-label="Longitude"
                    type="number"
                    step="any"
                    value={lng}
                    onChange={(e) => setLng(e.target.value)}
                    placeholder="Longitude"
                    className="rounded-[12px] border-[1.5px] border-[#2A1E17] bg-[#FAF5E6] px-3.5 py-2.5 text-sm text-[#2A1E17] focus:bg-white focus:outline-none"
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
                  Default budget (₹, optional)
                </label>
                <input
                  id="budget"
                  type="number"
                  min={1}
                  value={budget}
                  onChange={(e) => setBudget(e.target.value)}
                  className="mt-1.5 w-full rounded-[12px] border-[1.5px] border-[#2A1E17] bg-[#FAF5E6] px-3.5 py-2.5 text-sm text-[#2A1E17] focus:bg-white focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={saving}
                className="min-h-[46px] w-full rounded-full border-[1.5px] border-[#2A1E17] bg-[#2A1E17] px-5 py-2.5 text-sm font-semibold text-[#FAF5E6] shadow-[3px_3px_0_#2A1E17] transition hover:-translate-y-0.5 hover:bg-[#3C2B22] active:scale-[0.98] disabled:opacity-60"
              >
                {saving ? "Saving..." : "Save profile"}
              </button>
            </form>
          </div>
        )}
      </main>
    </div>
  );
}
