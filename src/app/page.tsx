import Link from "next/link";
import { AppHeader } from "@/components/AppHeader";

const safetyPillars = [
  {
    title: "Diet & Allergen Enforcement",
    description:
      "Every dish is checked by deterministic server code against Veg, Jain, Eggetarian, and 7 normalized allergens.",
  },
  {
    title: "Prompt-Injection Isolation",
    description:
      "Untrusted restaurant descriptions are stored safely and never returned by APIs, services, or logs.",
  },
  {
    title: "Confirmed Ordering & Receipts",
    description:
      "Orders require a short-lived, hash-bound confirmation ID and produce a readable safety receipt.",
  },
];

export default function HomePage() {
  return (
    <div className="flex min-h-screen flex-col">
      <AppHeader />
      <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col justify-between px-6 py-12">
        <div>
          <span className="inline-block rounded-full bg-teal-50 px-3 py-1 text-xs font-semibold tracking-wide text-teal-800 uppercase">
            SafeTable Commerce
          </span>
          <h1 className="mt-3 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
            Twiggy Genie
          </h1>
          <p className="mt-4 max-w-2xl text-lg leading-relaxed text-slate-700">
            Food ordering across 6 Indian cities that is safe for everyone at the table — with
            proof. Every safety check runs in deterministic backend code before a dish enters your
            cart or an order is placed.
          </p>

          <div className="mt-6 flex flex-wrap gap-3">
            <Link
              href="/signup"
              className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white transition hover:bg-teal-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
            >
              Create Account
            </Link>
            <Link
              href="/profile"
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:border-teal-700 hover:text-teal-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
            >
              Manage Safety Profile
            </Link>
            <Link
              href="/api/health"
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:border-teal-700 hover:text-teal-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
            >
              API Health
            </Link>
          </div>

          <section aria-label="Safety guarantees" className="mt-10 grid gap-6 sm:grid-cols-3">
            {safetyPillars.map((pillar) => (
              <div
                key={pillar.title}
                className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs"
              >
                <h2 className="text-base font-semibold text-slate-900">{pillar.title}</h2>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">{pillar.description}</p>
              </div>
            ))}
          </section>
        </div>

        <footer className="mt-16 border-t border-slate-200 pt-6 text-xs text-slate-500">
          Twiggy Genie · SafeTable Architecture · Region: sin1
        </footer>
      </main>
    </div>
  );
}
