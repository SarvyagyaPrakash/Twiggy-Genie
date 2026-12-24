import Link from "next/link";
import { AppHeader } from "@/components/AppHeader";

const safetyPillars = [
  {
    title: "Diet & Allergen Enforcement",
    description:
      "Every dish is checked by deterministic server code against Veg, Jain, Eggetarian, and 7 normalized allergens before entering the cart.",
  },
  {
    title: "Prompt-Injection Isolation",
    description:
      "Untrusted restaurant descriptions are stripped by APIs and scrubbed again by our tool-output firewall.",
  },
  {
    title: "Explicit Confirmation Gate",
    description:
      "Genie cannot even see place_order until you click Confirm order or give a plain yes on the preview card.",
  },
];

const usageModes = [
  {
    title: "1. Web Chat (/genie)",
    description:
      "Order naturally in English or Hinglish, inspect every MCP tool call live, and confirm with a safety receipt.",
    href: "/try",
    cta: "Try as guest",
  },
  {
    title: "2. Remote MCP (/mcp)",
    description:
      "Connect Claude Desktop, Cursor, or MCP Inspector with 12 typed tools over Streamable HTTP and Bearer auth.",
    href: "/connect",
    cta: "Connect an AI app",
  },
  {
    title: "3. Commerce API (/api/*)",
    description:
      "Full REST endpoints for search, menus, carts, confirmation previews, and order lifecycle simulation.",
    href: "/api/health",
    cta: "Check API health",
  },
];

export default function HomePage() {
  return (
    <div className="flex min-h-screen flex-col bg-slate-50">
      <AppHeader />
      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col justify-between px-4 py-10 sm:px-6">
        <div>
          <span className="inline-block rounded-full bg-teal-50 px-3 py-1 text-xs font-semibold tracking-wide text-teal-800 uppercase">
            SafeTable Commerce · 6 Indian Cities
          </span>
          <h1 className="mt-3 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
            Twiggy Genie
          </h1>
          <p className="mt-4 max-w-2xl text-base leading-relaxed text-slate-700 sm:text-lg">
            Ask for &ldquo;something spicy under ₹300 that arrives in 30 minutes, no peanuts, I am
            vegetarian&rdquo; in Genie or any MCP-compatible assistant. Server-side code verifies
            every dish and waits for your explicit yes before ordering.
          </p>

          <div className="mt-6 flex flex-wrap gap-3">
            <Link
              href="/try"
              className="rounded-lg bg-teal-700 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-teal-800 motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
            >
              Try as guest (20s)
            </Link>
            <Link
              href="/genie"
              className="rounded-lg border border-teal-700 bg-white px-5 py-2.5 text-sm font-semibold text-teal-800 transition hover:bg-teal-50 motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
            >
              Open Genie Chat
            </Link>
            <Link
              href="/connect"
              className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition hover:border-teal-700 hover:text-teal-700 motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
            >
              Connect MCP
            </Link>
            <a
              href="https://github.com/SarvyagyaPrakash/Twiggy-Genie"
              target="_blank"
              rel="noreferrer"
              className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition hover:border-teal-700 hover:text-teal-700 motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
            >
              GitHub & Docs
            </a>
          </div>

          <section
            aria-label="How an order flows"
            className="mt-10 rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
          >
            <h2 className="text-sm font-semibold tracking-wide text-slate-700 uppercase">
              Live flow preview
            </h2>
            <div className="mt-3 grid gap-3 sm:grid-cols-3">
              <div className="rounded-lg bg-slate-50 p-3 text-sm text-slate-700">
                <p className="font-semibold text-slate-900">1. Ask naturally</p>
                <p className="mt-1 text-xs text-slate-600">
                  &ldquo;Spicy veg under ₹300, no peanuts, arrives in 30m&rdquo;
                </p>
              </div>
              <div className="rounded-lg bg-slate-50 p-3 text-sm text-slate-700">
                <p className="font-semibold text-slate-900">2. Verified MCP tool calls</p>
                <p className="mt-1 text-xs text-slate-600">
                  search_restaurants → add_to_cart → preview_order (all rules PASS)
                </p>
              </div>
              <div className="rounded-lg bg-teal-50 p-3 text-sm text-teal-900">
                <p className="font-semibold">3. Explicit Confirm button</p>
                <p className="mt-1 text-xs text-teal-800">
                  Order is placed only after you approve the preview receipt.
                </p>
              </div>
            </div>
          </section>

          <section
            aria-label="Three ways to use Twiggy Genie"
            className="mt-8 grid gap-5 sm:grid-cols-3"
          >
            {usageModes.map((mode) => (
              <div
                key={mode.title}
                className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
              >
                <div>
                  <h2 className="text-base font-semibold text-slate-900">{mode.title}</h2>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600">{mode.description}</p>
                </div>
                <Link
                  href={mode.href}
                  className="mt-4 inline-block text-sm font-semibold text-teal-700 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
                >
                  {mode.cta} →
                </Link>
              </div>
            ))}
          </section>

          <section aria-label="Safety guarantees" className="mt-8 grid gap-5 sm:grid-cols-3">
            {safetyPillars.map((pillar) => (
              <div
                key={pillar.title}
                className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
              >
                <h2 className="text-base font-semibold text-slate-900">{pillar.title}</h2>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">{pillar.description}</p>
              </div>
            ))}
          </section>
        </div>

        <footer className="mt-12 border-t border-slate-200 pt-6 text-xs text-slate-500">
          Twiggy Genie · SafeTable Architecture · 120 restaurants · 3,000 dishes · Region: sin1 ·{" "}
          <a
            href="https://open-meteo.com/"
            target="_blank"
            rel="noreferrer"
            className="underline hover:text-slate-800"
          >
            Weather data by Open-Meteo.com
          </a>
        </footer>
      </main>
    </div>
  );
}
