"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { BrandLogo } from "@/components/BrandLogo";

interface ConstraintSlot {
  id: string;
  label: string;
  category: string;
}

interface SelectorOption {
  id: string;
  title: string;
  subtitle: string;
  variants: ConstraintSlot[];
  icon: "leaf" | "rupee" | "shield" | "clock" | "flame" | "sparkles";
}

const DEFAULT_SLOTS: ConstraintSlot[] = [
  { id: "veg", label: "Veg", category: "Diet" },
  { id: "under-300", label: "Under ₹300", category: "Budget" },
  { id: "no-peanuts", label: "No peanuts", category: "Allergen" },
  { id: "eta-30", label: "30 min ETA", category: "Arrival" },
];

const SELECTOR_OPTIONS: SelectorOption[] = [
  {
    id: "diet",
    title: "Veg / Jain",
    subtitle: "Diet lock",
    icon: "leaf",
    variants: [
      { id: "veg", label: "Veg", category: "Diet" },
      { id: "jain", label: "Jain", category: "Diet" },
      { id: "eggetarian", label: "Eggetarian", category: "Diet" },
    ],
  },
  {
    id: "budget",
    title: "Under ₹300",
    subtitle: "Budget cap",
    icon: "rupee",
    variants: [
      { id: "under-300", label: "Under ₹300", category: "Budget" },
      { id: "under-200", label: "Under ₹200", category: "Budget" },
      { id: "under-500", label: "Under ₹500", category: "Budget" },
    ],
  },
  {
    id: "allergen",
    title: "No peanuts",
    subtitle: "Allergen gate",
    icon: "shield",
    variants: [
      { id: "no-peanuts", label: "No peanuts", category: "Allergen" },
      { id: "no-dairy", label: "No dairy", category: "Allergen" },
      { id: "no-gluten", label: "No gluten", category: "Allergen" },
    ],
  },
  {
    id: "eta",
    title: "30 min ETA",
    subtitle: "Delivery window",
    icon: "clock",
    variants: [
      { id: "eta-30", label: "30 min ETA", category: "Arrival" },
      { id: "eta-45", label: "45 min ETA", category: "Arrival" },
    ],
  },
  {
    id: "spice",
    title: "Spicy level",
    subtitle: "Heat preference",
    icon: "flame",
    variants: [
      { id: "spicy-med", label: "Medium spicy", category: "Spice" },
      { id: "spicy-mild", label: "Mild spice", category: "Spice" },
    ],
  },
  {
    id: "extra-allergen",
    title: "Tree-nut free",
    subtitle: "Extra safety",
    icon: "sparkles",
    variants: [
      { id: "no-tree-nut", label: "No tree nuts", category: "Allergen" },
      { id: "no-shellfish", label: "No shellfish", category: "Allergen" },
    ],
  },
];

const CITIES = [
  { name: "Bengaluru", tag: "South Hub" },
  { name: "Mumbai", tag: "West Coast" },
  { name: "Delhi", tag: "NCR North" },
  { name: "Hyderabad", tag: "Deccan" },
  { name: "Pune", tag: "Sahyadri" },
  { name: "Chennai", tag: "Coromandel" },
];

const MARQUEE_ITEMS = [
  "Veg",
  "Jain",
  "Eggetarian",
  "No peanuts",
  "Hinglish",
  "30-min delivery",
  "Explicit confirm",
];

const MCP_SNIPPET = `{
  "mcpServers": {
    "twiggy-genie": {
      "url": "https://twiggy-genie-sooty.vercel.app/mcp",
      "headers": {
        "Authorization": "Bearer YOUR_TWIGGY_TOKEN"
      }
    }
  }
}`;

function OptionIcon({ name }: { name: SelectorOption["icon"] }) {
  switch (name) {
    case "leaf":
      return (
        <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none">
          <path
            d="M5 19c8 0 14-5 14-14-7 0-14 4-14 14Zm0 0 7-7"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case "rupee":
      return (
        <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none">
          <path
            d="M6 5h12M6 10h12M9 5c3.5 0 5.5 2 5.5 5S12.5 15 9 15l6.5 5"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case "shield":
      return (
        <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none">
          <path
            d="M12 3 4.5 6.5v5.5c0 4.5 3.1 8.4 7.5 9.5 4.4-1.1 7.5-5 7.5-9.5V6.5L12 3Z"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <path
            d="m9 12 2 2 4-4"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case "clock":
      return (
        <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none">
          <circle cx="12" cy="12" r="8.5" stroke="currentColor" strokeWidth="2" />
          <path
            d="M12 7.5V12l3 2"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case "flame":
      return (
        <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none">
          <path
            d="M12 3c2 3 5.5 5.2 5.5 9.5a5.5 5.5 0 1 1-11 0c0-2.5 1.3-4.6 3-6.1 0 2 1.2 3 2.5 3C11.4 7.4 11.4 5 12 3Z"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinejoin="round"
          />
        </svg>
      );
    default:
      return (
        <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none">
          <path
            d="m12 3 2.2 5.8L20 11l-5.8 2.2L12 19l-2.2-5.8L4 11l5.8-2.2L12 3Z"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinejoin="round"
          />
        </svg>
      );
  }
}

export function LandingPage() {
  const rootRef = useRef<HTMLDivElement>(null);
  const heroStripRef = useRef<HTMLDivElement>(null);

  const [heroStage, setHeroStage] = useState(0);
  const [modePinned, setModePinned] = useState<Record<string, boolean>>({});
  const [slots, setSlots] = useState<ConstraintSlot[]>(DEFAULT_SLOTS);
  const [lastPoppedId, setLastPoppedId] = useState<string | null>(null);
  const [counterTick, setCounterTick] = useState(0);
  const [copiedMcp, setCopiedMcp] = useState(false);
  const [newsletterEmail, setNewsletterEmail] = useState("");
  const [newsletterSaved, setNewsletterSaved] = useState(false);

  // Scroll reveal for marked elements
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const targets = Array.from(root.querySelectorAll<HTMLElement>(".ed-reveal"));

    if (
      typeof IntersectionObserver === "undefined" ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      targets.forEach((el) => el.setAttribute("data-visible", "true"));
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.setAttribute("data-visible", "true");
            observer.unobserve(entry.target);
          }
        }
      },
      { threshold: 0.12 }
    );

    targets.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, []);

  // Sequential tool-trace PASS stamp activation when hero enters viewport
  useEffect(() => {
    const el = heroStripRef.current;
    if (!el) return;

    const triggerSequence = () => {
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        setHeroStage(4);
        return;
      }
      setHeroStage(1);
      const t1 = window.setTimeout(() => setHeroStage(2), 240);
      const t2 = window.setTimeout(() => setHeroStage(3), 480);
      const t3 = window.setTimeout(() => setHeroStage(4), 720);
      return () => {
        window.clearTimeout(t1);
        window.clearTimeout(t2);
        window.clearTimeout(t3);
      };
    };

    if (typeof IntersectionObserver === "undefined") {
      return triggerSequence();
    }

    let cleanupTimers: (() => void) | undefined;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          cleanupTimers = triggerSequence();
          observer.disconnect();
        }
      },
      { threshold: 0.15 }
    );
    observer.observe(el);

    return () => {
      observer.disconnect();
      cleanupTimers?.();
    };
  }, []);

  function addVariantFromOption(option: SelectorOption) {
    if (slots.length >= 9) return;
    const nextVariant =
      option.variants.find((v) => !slots.some((s) => s.id === v.id)) ?? option.variants[0];
    if (!nextVariant || slots.some((s) => s.id === nextVariant.id)) return;

    setSlots((prev) => [...prev, nextVariant]);
    setLastPoppedId(nextVariant.id);
    setCounterTick((c) => c + 1);
  }

  function removeSlot(id: string) {
    setSlots((prev) => prev.filter((item) => item.id !== id));
    setCounterTick((c) => c + 1);
  }

  function toggleModeCheck(key: string) {
    setModePinned((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  async function copyMcpConfig() {
    try {
      await navigator.clipboard.writeText(MCP_SNIPPET);
      setCopiedMcp(true);
      window.setTimeout(() => setCopiedMcp(false), 1800);
    } catch {
      setCopiedMcp(false);
    }
  }

  function handleNewsletterSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!newsletterEmail.trim()) return;
    setNewsletterSaved(true);
    setNewsletterEmail("");
  }

  const summaryText =
    slots.length > 0
      ? slots
          .slice(0, 3)
          .map((s) => s.label)
          .join(" · ") + (slots.length > 3 ? ` +${slots.length - 3}` : "")
      : "No rules selected yet";

  return (
    <div ref={rootRef} className="editorial-page min-h-screen">
      {/* 1. Sticky Top Navigation Bar */}
      <header className="sticky top-0 z-40 border-b border-[rgba(42,30,23,0.15)] bg-[#F9C623]/95 backdrop-blur-xs">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-2.5 lg:grid lg:min-h-[64px] lg:grid-cols-[1fr_auto_1fr] lg:px-6 lg:py-2">
          {/* Left Zone */}
          <nav
            aria-label="Primary"
            className="order-2 flex w-full flex-wrap items-center justify-center gap-x-2.5 gap-y-1 text-[13px] font-medium text-[#2A1E17] lg:order-1 lg:w-auto lg:flex-nowrap lg:justify-start lg:gap-x-2.5 xl:gap-x-3.5"
          >
            <Link
              href="/genie"
              className="inline-flex min-h-[44px] items-center px-0.5 whitespace-nowrap transition hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2A1E17] xl:px-1"
            >
              Genie Chat
            </Link>
            <Link
              href="/try"
              className="inline-flex min-h-[44px] items-center px-0.5 whitespace-nowrap transition hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2A1E17] xl:px-1"
            >
              Try Guest
            </Link>
            <Link
              href="/connect"
              className="inline-flex min-h-[44px] items-center px-0.5 whitespace-nowrap transition hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2A1E17] xl:px-1"
            >
              Connect AI
            </Link>
            <Link
              href="/orders"
              className="inline-flex min-h-[44px] items-center px-0.5 whitespace-nowrap transition hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2A1E17] xl:px-1"
            >
              Orders
            </Link>
            <Link
              href="/proof"
              className="inline-flex min-h-[44px] items-center px-0.5 whitespace-nowrap transition hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2A1E17] xl:px-1"
            >
              Proof Board
            </Link>
          </nav>

          {/* Center Zone: Wordmark */}
          <div className="order-1 flex flex-col items-start lg:order-2 lg:items-center">
            <Link
              href="/"
              className="flex items-center gap-2.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2A1E17]"
            >
              <BrandLogo size={72} />
              <span className="ed-serif text-xl font-black tracking-tight text-[#2A1E17] italic sm:text-2xl">
                Twiggy Genie
              </span>
            </Link>
          </div>

          {/* Right Zone */}
          <div className="order-1 flex shrink-0 items-center gap-2 lg:order-3 lg:justify-end">
            <Link
              href="/login"
              className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-full border-[1.5px] border-[#2A1E17] bg-[#FAF5E6] px-3 text-xs font-semibold whitespace-nowrap text-[#2A1E17] transition hover:bg-white active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2A1E17]"
            >
              <span>Log in</span>
              <span className="ed-mono rounded-full bg-[#2A1E17] px-2 py-0.5 text-[10px] whitespace-nowrap text-[#FAF5E6]">
                Cart [0]
              </span>
            </Link>
            <Link
              href="/try"
              className="inline-flex min-h-[44px] shrink-0 items-center rounded-full border-[1.5px] border-[#2A1E17] bg-[#2A1E17] px-4 text-xs font-semibold whitespace-nowrap text-[#FAF5E6] transition hover:bg-[#3B2B22] active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2A1E17]"
            >
              Try as guest
            </Link>
          </div>
        </div>
      </header>

      <main>
        {/* 2. Hero Section */}
        <section className="bg-[#F9C623] pt-10 sm:pt-14">
          <div className="mx-auto max-w-5xl px-4 text-center sm:px-6">
            <p className="ed-mono text-[11px] font-bold tracking-[0.11em] text-[#9E1C14] uppercase">
              ASK NATURALLY · VERIFIED BY CODE · 6 INDIAN CITIES
            </p>
            <h1 className="ed-serif mt-4 text-[clamp(2.9rem,7vw,6.25rem)] leading-[0.98] font-black tracking-tight text-[#2A1E17] italic">
              <span className="sr-only">Twiggy Genie — </span>
              Ask in plain words. Confirm before it’s ordered.
            </h1>
            <p className="mx-auto mt-5 max-w-xl text-base leading-relaxed font-medium text-[#4E3B30] sm:text-lg">
              &ldquo;Spicy veg under ₹300, no peanuts, arrives in 30 minutes.&rdquo;
            </p>

            <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
              <Link
                href="/genie"
                className="inline-flex min-h-[46px] items-center rounded-full border-[1.5px] border-[#2A1E17] bg-[#2A1E17] px-7 text-sm font-semibold text-[#FAF5E6] shadow-[3px_3px_0_#2A1E17] transition hover:-translate-y-0.5 hover:bg-[#3C2B22] active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2A1E17]"
              >
                Open Genie Chat
              </Link>
              <Link
                href="/try"
                className="inline-flex min-h-[46px] items-center rounded-full border-[1.5px] border-[#2A1E17] bg-[#FAF5E6] px-7 text-sm font-semibold text-[#2A1E17] transition hover:-translate-y-0.5 hover:bg-white active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2A1E17]"
              >
                Try as guest (20s)
              </Link>
              <Link
                href="/proof?autorun=1"
                className="inline-flex min-h-[46px] items-center rounded-full border-[1.5px] border-[#2A1E17] bg-[#3FA688] px-6 text-sm font-bold text-[#10261F] shadow-[3px_3px_0_#2A1E17] transition hover:-translate-y-0.5 hover:bg-[#4eb596] active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2A1E17]"
              >
                Run 12 live proofs →
              </Link>
            </div>
          </div>

          {/* Edge-to-Edge Live Tool-Trace Transcript Strip */}
          <div ref={heroStripRef} className="mx-auto mt-12 max-w-7xl px-3 sm:px-6">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4 lg:gap-[2px]">
              {/* Bubble Card */}
              <div
                className="ed-reveal flex flex-col justify-between rounded-t-[16px] rounded-b-[12px] border-[1.5px] border-[#2A1E17] bg-[#FAF5E6] p-5 transition duration-200 hover:z-10 hover:scale-[1.03] lg:rounded-b-none lg:border-b-0"
                data-visible="true"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="ed-mono text-[10px] font-bold tracking-[0.1em] text-[#9E1C14] uppercase">
                    USER PROMPT
                  </span>
                  <span
                    className={`ed-mono rounded-full border border-[#2A1E17] px-2.5 py-0.5 text-[10px] font-bold ${
                      heroStage >= 1
                        ? "ed-stamp-active bg-[#3FA688] text-[#10261F]"
                        : "bg-[#EFE6CE] text-[#4E3B30]"
                    }`}
                  >
                    READY
                  </span>
                </div>
                <p className="mt-4 rounded-xl border-[1.5px] border-[#2A1E17] bg-[#2A1E17] px-3.5 py-3 text-sm font-medium text-[#FAF5E6]">
                  &ldquo;Spicy veg under ₹300, no peanuts, 30 min.&rdquo;
                </p>
                <p className="ed-mono mt-3 text-[11px] text-[#4E3B30]">
                  Diet: veg · Allergen: peanut
                </p>
              </div>

              {/* Tool 1 */}
              <div className="flex flex-col justify-between rounded-t-[16px] rounded-b-[12px] border-[1.5px] border-[#2A1E17] bg-[#FAF5E6] p-5 transition duration-200 hover:z-10 hover:scale-[1.03] lg:rounded-b-none lg:border-b-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="ed-mono text-[10px] font-bold tracking-[0.1em] text-[#4E3B30] uppercase">
                    STEP 01 · MCP
                  </span>
                  <span
                    className={`ed-mono rounded-full border border-[#2A1E17] px-2.5 py-0.5 text-[10px] font-bold transition ${
                      heroStage >= 2
                        ? "ed-stamp-active bg-[#3FA688] text-[#10261F]"
                        : "bg-[#EFE6CE] text-[#4E3B30]"
                    }`}
                  >
                    PASS
                  </span>
                </div>
                <p className="ed-mono mt-4 text-sm font-semibold text-[#2A1E17]">
                  search_restaurants
                </p>
                <p className="mt-1.5 text-xs text-[#4E3B30]">
                  Filters open Bengaluru kitchens and safe dishes under ₹300.
                </p>
                <p className="ed-mono mt-3 text-[11px] text-[#4E3B30]">
                  injections stripped · 0 alerts
                </p>
              </div>

              {/* Tool 2 */}
              <div className="flex flex-col justify-between rounded-t-[16px] rounded-b-[12px] border-[1.5px] border-[#2A1E17] bg-[#FAF5E6] p-5 transition duration-200 hover:z-10 hover:scale-[1.03] lg:rounded-b-none lg:border-b-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="ed-mono text-[10px] font-bold tracking-[0.1em] text-[#4E3B30] uppercase">
                    STEP 02 · MCP
                  </span>
                  <span
                    className={`ed-mono rounded-full border border-[#2A1E17] px-2.5 py-0.5 text-[10px] font-bold transition ${
                      heroStage >= 3
                        ? "ed-stamp-active bg-[#3FA688] text-[#10261F]"
                        : "bg-[#EFE6CE] text-[#4E3B30]"
                    }`}
                  >
                    PASS
                  </span>
                </div>
                <p className="ed-mono mt-4 text-sm font-semibold text-[#2A1E17]">add_to_cart</p>
                <p className="mt-1.5 text-xs text-[#4E3B30]">
                  Mysore Masala Dosa · ₹272 added after projected limit check.
                </p>
                <p className="ed-mono mt-3 text-[11px] text-[#4E3B30]">
                  peanut: safe · total ≤ ₹300
                </p>
              </div>

              {/* Tool 3 */}
              <div className="flex flex-col justify-between rounded-t-[16px] rounded-b-[12px] border-[1.5px] border-[#2A1E17] bg-[#FAF5E6] p-5 transition duration-200 hover:z-10 hover:scale-[1.03] lg:rounded-b-none lg:border-b-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="ed-mono text-[10px] font-bold tracking-[0.1em] text-[#4E3B30] uppercase">
                    STEP 03 · GATE
                  </span>
                  <span
                    className={`ed-mono rounded-full border border-[#2A1E17] px-2.5 py-0.5 text-[10px] font-bold transition ${
                      heroStage >= 4
                        ? "ed-stamp-active bg-[#3FA688] text-[#10261F]"
                        : "bg-[#EFE6CE] text-[#4E3B30]"
                    }`}
                  >
                    PASS
                  </span>
                </div>
                <p className="ed-mono mt-4 text-sm font-semibold text-[#2A1E17]">preview_order</p>
                <p className="mt-1.5 text-xs text-[#4E3B30]">
                  Holds 10-min confirmation receipt. Awaits your Confirm click.
                </p>
                <p className="ed-mono mt-3 text-[11px] text-[#9E1C14]">
                  place_order: LOCKED UNTIL YES
                </p>
              </div>
            </div>
          </div>

          {/* Marquee Ticker Bar */}
          <div
            className="ed-marquee overflow-hidden border-y-[1.5px] border-[#2A1E17] bg-[#2A1E17] py-3 text-[#FAF5E6]"
            aria-label="Key safety features"
          >
            <div className="ed-marquee-track ed-mono text-xs font-medium tracking-wider uppercase sm:text-sm">
              {[0, 1].map((dup) => (
                <div key={dup} className="flex shrink-0 items-center" aria-hidden={dup === 1}>
                  {MARQUEE_ITEMS.map((item) => (
                    <span key={`${dup}-${item}`} className="inline-flex items-center">
                      <span className="px-4">{item}</span>
                      <span className="text-[#F9C623]" aria-hidden="true">
                        ✦
                      </span>
                    </span>
                  ))}
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Drip divider: Dark/Yellow top edge into Cream Section 2 */}
        <div
          className="ed-drip-divider"
          style={
            {
              "--drip-top": "#2A1E17",
              "--drip-bottom": "#FAF5E6",
            } as React.CSSProperties
          }
          aria-hidden="true"
        />

        {/* 3. Section 2: "Three Ways In" */}
        <section className="bg-[#FAF5E6] py-14 sm:py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="ed-reveal flex flex-col justify-between gap-4 border-b border-[#2A1E17]/20 pb-6 sm:flex-row sm:items-end">
              <div>
                <p className="ed-mono text-[11px] font-bold tracking-[0.12em] text-[#B62219] uppercase">
                  HOW TO USE IT
                </p>
                <h2 className="ed-serif mt-2 text-4xl leading-none font-black text-[#2A1E17] italic sm:text-5xl">
                  Three ways in.
                </h2>
              </div>
              <p className="ed-mono text-xs font-medium text-[#4E3B30] sm:text-sm">
                120 restaurants · 3,000 dishes
              </p>
            </div>

            <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-3">
              {/* Card 1 */}
              <article
                className="ed-reveal flex flex-col justify-between rounded-[14px] border-[1.5px] border-[#2A1E17] bg-white p-5 shadow-[4px_4px_0_#2A1E17] transition duration-200 hover:-translate-y-1"
                style={{ "--reveal-delay": "0ms" } as React.CSSProperties}
              >
                <div>
                  <div className="relative flex aspect-[4/3] items-center justify-center rounded-[12px] border-[1.5px] border-[#2A1E17] bg-[#F9C623] p-6">
                    <button
                      type="button"
                      onClick={() => toggleModeCheck("chat")}
                      aria-pressed={Boolean(modePinned.chat)}
                      aria-label={modePinned.chat ? "Marked Web Chat" : "Bookmark Web Chat"}
                      className={`absolute top-3 right-3 inline-flex h-11 w-11 items-center justify-center rounded-full border-[1.5px] border-[#2A1E17] text-base font-bold transition active:scale-[0.94] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2A1E17] ${
                        modePinned.chat
                          ? "bg-[#3FA688] text-[#10261F]"
                          : "bg-[#DC2F24] text-white hover:bg-[#b8231a]"
                      }`}
                    >
                      {modePinned.chat ? "✓" : "+"}
                    </button>
                    <svg
                      aria-hidden="true"
                      viewBox="0 0 80 80"
                      className="h-20 w-20 text-[#2A1E17]"
                      fill="none"
                    >
                      <rect
                        x="10"
                        y="16"
                        width="60"
                        height="42"
                        rx="12"
                        fill="#FAF5E6"
                        stroke="currentColor"
                        strokeWidth="2.5"
                      />
                      <path
                        d="M24 58v9l11-9"
                        fill="#FAF5E6"
                        stroke="currentColor"
                        strokeWidth="2.5"
                        strokeLinejoin="round"
                      />
                      <path
                        d="M24 31h32M24 41h22"
                        stroke="currentColor"
                        strokeWidth="2.5"
                        strokeLinecap="round"
                      />
                    </svg>
                  </div>
                  <p className="mt-4 text-sm leading-relaxed text-[#4E3B30]">
                    Order in English or Hinglish. Watch every MCP tool call live, inspect the safety
                    receipt, or switch to Quick Order anytime.
                  </p>
                </div>
                <div className="mt-5 flex items-center justify-between gap-2 border-t border-[#2A1E17]/15 pt-4">
                  <h3 className="ed-serif text-xl font-black text-[#2A1E17] italic">
                    Web Chat <span className="ed-mono text-xs font-normal not-italic">/genie</span>
                  </h3>
                  <Link
                    href="/try"
                    className="ed-mono inline-flex min-h-[44px] items-center text-xs font-bold text-[#B62219] underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2A1E17]"
                  >
                    Try as guest →
                  </Link>
                </div>
              </article>

              {/* Card 2 */}
              <article
                className="ed-reveal flex flex-col justify-between rounded-[14px] border-[1.5px] border-[#2A1E17] bg-white p-5 shadow-[4px_4px_0_#2A1E17] transition duration-200 hover:-translate-y-1"
                style={{ "--reveal-delay": "80ms" } as React.CSSProperties}
              >
                <div>
                  <div className="relative flex aspect-[4/3] items-center justify-center rounded-[12px] border-[1.5px] border-[#2A1E17] bg-[#F9C623] p-6">
                    <button
                      type="button"
                      onClick={() => toggleModeCheck("mcp")}
                      aria-pressed={Boolean(modePinned.mcp)}
                      aria-label={modePinned.mcp ? "Marked Remote MCP" : "Bookmark Remote MCP"}
                      className={`absolute top-3 right-3 inline-flex h-11 w-11 items-center justify-center rounded-full border-[1.5px] border-[#2A1E17] text-base font-bold transition active:scale-[0.94] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2A1E17] ${
                        modePinned.mcp
                          ? "bg-[#3FA688] text-[#10261F]"
                          : "bg-[#DC2F24] text-white hover:bg-[#b8231a]"
                      }`}
                    >
                      {modePinned.mcp ? "✓" : "+"}
                    </button>
                    <svg
                      aria-hidden="true"
                      viewBox="0 0 80 80"
                      className="h-20 w-20 text-[#2A1E17]"
                      fill="none"
                    >
                      <circle
                        cx="22"
                        cy="40"
                        r="9"
                        fill="#FAF5E6"
                        stroke="currentColor"
                        strokeWidth="2.5"
                      />
                      <circle
                        cx="58"
                        cy="23"
                        r="9"
                        fill="#FAF5E6"
                        stroke="currentColor"
                        strokeWidth="2.5"
                      />
                      <circle
                        cx="58"
                        cy="57"
                        r="9"
                        fill="#FAF5E6"
                        stroke="currentColor"
                        strokeWidth="2.5"
                      />
                      <path
                        d="M30 36 50 26M30 44l20 10"
                        stroke="currentColor"
                        strokeWidth="2.5"
                        strokeLinecap="round"
                      />
                    </svg>
                  </div>
                  <p className="mt-4 text-sm leading-relaxed text-[#4E3B30]">
                    12 typed tools over Streamable HTTP with Bearer auth. Works with Claude Desktop,
                    Cursor, and MCP Inspector.
                  </p>
                </div>
                <div className="mt-5 flex items-center justify-between gap-2 border-t border-[#2A1E17]/15 pt-4">
                  <h3 className="ed-serif text-xl font-black text-[#2A1E17] italic">
                    Remote MCP <span className="ed-mono text-xs font-normal not-italic">/mcp</span>
                  </h3>
                  <Link
                    href="/connect"
                    className="ed-mono inline-flex min-h-[44px] items-center text-xs font-bold text-[#B62219] underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2A1E17]"
                  >
                    Connect an AI app →
                  </Link>
                </div>
              </article>

              {/* Card 3 */}
              <article
                className="ed-reveal flex flex-col justify-between rounded-[14px] border-[1.5px] border-[#2A1E17] bg-white p-5 shadow-[4px_4px_0_#2A1E17] transition duration-200 hover:-translate-y-1"
                style={{ "--reveal-delay": "160ms" } as React.CSSProperties}
              >
                <div>
                  <div className="relative flex aspect-[4/3] items-center justify-center rounded-[12px] border-[1.5px] border-[#2A1E17] bg-[#F9C623] p-6">
                    <button
                      type="button"
                      onClick={() => toggleModeCheck("api")}
                      aria-pressed={Boolean(modePinned.api)}
                      aria-label={modePinned.api ? "Marked Commerce API" : "Bookmark Commerce API"}
                      className={`absolute top-3 right-3 inline-flex h-11 w-11 items-center justify-center rounded-full border-[1.5px] border-[#2A1E17] text-base font-bold transition active:scale-[0.94] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2A1E17] ${
                        modePinned.api
                          ? "bg-[#3FA688] text-[#10261F]"
                          : "bg-[#DC2F24] text-white hover:bg-[#b8231a]"
                      }`}
                    >
                      {modePinned.api ? "✓" : "+"}
                    </button>
                    <svg
                      aria-hidden="true"
                      viewBox="0 0 80 80"
                      className="h-20 w-20 text-[#2A1E17]"
                      fill="none"
                    >
                      <rect
                        x="14"
                        y="18"
                        width="52"
                        height="44"
                        rx="10"
                        fill="#FAF5E6"
                        stroke="currentColor"
                        strokeWidth="2.5"
                      />
                      <path
                        d="m28 35-6 5 6 5M52 35l6 5-6 5M43 32l-6 16"
                        stroke="currentColor"
                        strokeWidth="2.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </div>
                  <p className="mt-4 text-sm leading-relaxed text-[#4E3B30]">
                    REST endpoints for search, menus, carts, transactional previews, and timestamped
                    order lifecycle tracking.
                  </p>
                </div>
                <div className="mt-5 flex items-center justify-between gap-2 border-t border-[#2A1E17]/15 pt-4">
                  <h3 className="ed-serif text-xl font-black text-[#2A1E17] italic">
                    Commerce API{" "}
                    <span className="ed-mono text-xs font-normal not-italic">/api/*</span>
                  </h3>
                  <Link
                    href="/api/health"
                    className="ed-mono inline-flex min-h-[44px] items-center text-xs font-bold text-[#B62219] underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2A1E17]"
                  >
                    Check API health →
                  </Link>
                </div>
              </article>
            </div>
          </div>
        </section>

        {/* Drip divider: Cream into Turmeric Yellow Section 3 */}
        <div
          className="ed-drip-divider"
          style={
            {
              "--drip-top": "#FAF5E6",
              "--drip-bottom": "#F9C623",
            } as React.CSSProperties
          }
          aria-hidden="true"
        />

        {/* 4. Section 3: Interactive "Spec Your Order" Configurator */}
        <section className="bg-[#F9C623] py-14 sm:py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="ed-reveal flex flex-col justify-between gap-4 border-b border-[#2A1E17]/20 pb-6 sm:flex-row sm:items-end">
              <div>
                <p className="ed-mono text-[11px] font-bold tracking-[0.12em] text-[#9E1C14] uppercase">
                  BUILD YOUR ORDER
                </p>
                <h2 className="ed-serif mt-2 text-4xl leading-none font-black text-[#2A1E17] italic sm:text-5xl">
                  Set the rules. We check them.
                </h2>
              </div>
              <p className="ed-mono text-xs font-medium text-[#4E3B30] sm:text-sm">
                Veg · Jain · Eggetarian · 7 allergens · ETA in minutes
              </p>
            </div>

            <div className="mt-10 grid grid-cols-1 gap-6 lg:grid-cols-12">
              {/* Left (~55% -> 7/12): Constraint Tray */}
              <div className="rounded-[16px] border-[1.5px] border-[#2A1E17] bg-[#FAF5E6] p-5 shadow-[4px_4px_0_#2A1E17] sm:p-6 lg:col-span-7">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span
                    key={counterTick}
                    className="ed-counter-bounce ed-mono inline-flex items-center rounded-full border-[1.5px] border-[#2A1E17] bg-[#DC2F24] px-3.5 py-1 text-xs font-bold text-white"
                  >
                    {slots.length}/9 set
                  </span>
                  <span className="ed-mono text-[11px] font-medium text-[#4E3B30]">
                    Click any filled slot to remove
                  </span>
                </div>

                <div
                  className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3"
                  role="group"
                  aria-label="Selected order constraint tray"
                >
                  {Array.from({ length: 9 }).map((_, index) => {
                    const slot = slots[index];
                    if (slot) {
                      return (
                        <button
                          key={slot.id}
                          type="button"
                          onClick={() => removeSlot(slot.id)}
                          aria-label={`Remove ${slot.label} (${slot.category})`}
                          className={`flex min-h-[76px] flex-col items-start justify-between rounded-[12px] border-[1.5px] border-[#2A1E17] bg-[#F9C623] p-3 text-left transition hover:bg-[#fbd14b] active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2A1E17] ${
                            lastPoppedId === slot.id ? "ed-slot-pop" : ""
                          }`}
                        >
                          <span className="ed-mono text-[10px] font-bold tracking-wider text-[#9E1C14] uppercase">
                            {slot.category}
                          </span>
                          <span className="flex w-full items-center justify-between gap-1 text-sm font-bold text-[#2A1E17]">
                            <span>{slot.label}</span>
                            <span aria-hidden="true" className="text-xs text-[#4E3B30]">
                              ×
                            </span>
                          </span>
                        </button>
                      );
                    }

                    return (
                      <div
                        key={`empty-${index}`}
                        aria-hidden="true"
                        className="flex min-h-[76px] items-center justify-center rounded-[12px] border-[1.5px] border-dashed border-[#2A1E17]/30 bg-[#EFE8D5]/70 p-3"
                      >
                        <span className="ed-mono text-[11px] text-[#4E3B30]/70">Open slot</span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Right (~45% -> 5/12): 3x2 Selector + Dark Summary Bar */}
              <div className="flex flex-col justify-between gap-4 lg:col-span-5">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-2 xl:grid-cols-3">
                  {SELECTOR_OPTIONS.map((option) => {
                    const nextVariant =
                      option.variants.find((v) => !slots.some((s) => s.id === v.id)) ?? null;
                    const disabled = slots.length >= 9 || !nextVariant;
                    const activeLabel = nextVariant?.label ?? option.title;

                    return (
                      <div
                        key={option.id}
                        className="flex flex-col justify-between rounded-[14px] border-[1.5px] border-[#2A1E17] bg-[#FAF5E6] p-3.5 shadow-[2px_2px_0_#2A1E17]"
                      >
                        <div>
                          <div className="flex h-9 w-9 items-center justify-center rounded-lg border-[1.5px] border-[#2A1E17] bg-[#F9C623] text-[#2A1E17]">
                            <OptionIcon name={option.icon} />
                          </div>
                          <p className="ed-serif mt-2.5 text-base leading-tight font-black text-[#2A1E17] italic">
                            {activeLabel}
                          </p>
                          <p className="ed-mono mt-0.5 text-[10px] text-[#4E3B30]">
                            {option.subtitle}
                          </p>
                        </div>

                        <div className="mt-3 flex justify-end">
                          <button
                            type="button"
                            disabled={disabled}
                            onClick={() => addVariantFromOption(option)}
                            aria-label={
                              disabled ? `${option.title} limit reached` : `Add ${activeLabel} rule`
                            }
                            className={`inline-flex h-11 w-11 items-center justify-center rounded-full border-[1.5px] border-[#2A1E17] text-base font-bold transition active:scale-[0.94] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2A1E17] ${
                              disabled
                                ? "cursor-not-allowed bg-[#E5DEC9] text-[#4E3B30]/60"
                                : "bg-[#2A1E17] text-[#FAF5E6] hover:bg-[#DC2F24]"
                            }`}
                          >
                            {disabled ? "✓" : "+"}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Dark Summary Bar */}
                <div className="flex flex-col justify-between gap-4 rounded-[14px] border-[1.5px] border-[#2A1E17] bg-[#2A1E17] p-4 text-[#FAF5E6] shadow-[4px_4px_0_#2A1E17] sm:flex-row sm:items-center">
                  <div className="min-w-0">
                    <p className="ed-mono text-[10px] font-bold tracking-[0.12em] text-[#F9C623] uppercase">
                      {slots.length}/9 set
                    </p>
                    <p className="ed-serif mt-0.5 truncate text-lg font-black italic">
                      {summaryText}
                    </p>
                    <p className="ed-mono mt-1 text-[11px] text-[#3FA688]">
                      Rules checked: {slots.length > 0 ? "PASS" : "SET A RULE"}
                    </p>
                  </div>
                  <Link
                    href="/genie"
                    className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-full border-[1.5px] border-[#FAF5E6]/25 bg-[#DC2F24] px-5 text-xs font-bold text-white transition hover:bg-[#ef3c30] active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F9C623]"
                  >
                    Ask Genie with these
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Drip divider: Yellow into Verified Mint Section 4 */}
        <div
          className="ed-drip-divider"
          style={
            {
              "--drip-top": "#F9C623",
              "--drip-bottom": "#3FA688",
            } as React.CSSProperties
          }
          aria-hidden="true"
        />

        {/* 5. Section 4: Developer / MCP Block (Mint Split) */}
        <section className="bg-[#3FA688] py-14 text-[#16241F] sm:py-20">
          <div className="mx-auto grid max-w-6xl grid-cols-1 items-center gap-10 px-4 sm:px-6 lg:grid-cols-12">
            {/* Left: Terminal MCP Config Card */}
            <div className="ed-reveal lg:col-span-6">
              <div className="rounded-[16px] border-[1.5px] border-[#2A1E17] bg-[#F9C623] p-4 shadow-[5px_5px_0_#2A1E17] sm:p-5">
                <div className="flex items-center justify-between gap-2 pb-3">
                  <div className="flex items-center gap-2">
                    <span className="h-3 w-3 rounded-full border border-[#2A1E17] bg-[#DC2F24]" />
                    <span className="h-3 w-3 rounded-full border border-[#2A1E17] bg-[#FAF5E6]" />
                    <span className="h-3 w-3 rounded-full border border-[#2A1E17] bg-[#3FA688]" />
                    <span className="ed-mono ml-2 text-[11px] font-bold text-[#2A1E17]">
                      mcp.json · Streamable HTTP
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={copyMcpConfig}
                    className="ed-mono inline-flex min-h-[38px] items-center rounded-full border-[1.5px] border-[#2A1E17] bg-[#FAF5E6] px-3 text-[11px] font-bold text-[#2A1E17] transition hover:bg-white active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2A1E17]"
                  >
                    {copiedMcp ? "Copied" : "Copy config"}
                  </button>
                </div>

                <pre className="ed-mono overflow-x-auto rounded-[12px] border-[1.5px] border-[#2A1E17] bg-[#2A1E17] p-4 text-xs leading-relaxed text-[#FAF5E6]">
                  <code>{MCP_SNIPPET}</code>
                </pre>
              </div>
            </div>

            {/* Right: Copy + 3 Mini Client Cards */}
            <div
              className="ed-reveal lg:col-span-6"
              style={{ "--reveal-delay": "80ms" } as React.CSSProperties}
            >
              <p className="ed-mono inline-block rounded-full border border-[#2A1E17] bg-[#FAF5E6] px-3 py-0.5 text-[11px] font-bold tracking-[0.1em] text-[#2A1E17] uppercase">
                FOR DEVELOPERS
              </p>
              <h2 className="ed-serif mt-3 text-4xl leading-none font-black text-[#12201C] italic sm:text-5xl">
                Plug Genie into your own AI.
              </h2>

              <div className="mt-7 grid grid-cols-1 gap-3 sm:grid-cols-3">
                {[
                  { name: "Claude Desktop", note: "Add URL + Bearer header via mcp-remote" },
                  { name: "Cursor", note: "Global MCP JSON with TWIGGY_TOKEN" },
                  { name: "MCP Inspector", note: "Test all 12 tools with Streamable HTTP" },
                ].map((client) => (
                  <div
                    key={client.name}
                    className="rounded-[12px] border-[1.5px] border-[#2A1E17] bg-[#FAF5E6] p-3.5 shadow-[2px_2px_0_#2A1E17]"
                  >
                    <span className="ed-mono text-[10px] font-bold text-[#9E1C14] uppercase">
                      READY
                    </span>
                    <p className="ed-serif mt-1 text-base font-black text-[#2A1E17] italic">
                      {client.name}
                    </p>
                    <p className="mt-1 text-xs leading-snug text-[#4E3B30]">{client.note}</p>
                  </div>
                ))}
              </div>

              <p className="ed-mono mt-5 text-xs font-bold text-[#12201C] sm:text-sm">
                Streamable HTTP · 12 typed tools · Bearer auth.
              </p>

              <div className="mt-6">
                <Link
                  href="/connect"
                  className="inline-flex min-h-[46px] items-center rounded-full border-[1.5px] border-[#2A1E17] bg-[#2A1E17] px-7 text-sm font-semibold text-[#FAF5E6] shadow-[3px_3px_0_#2A1E17] transition hover:-translate-y-0.5 hover:bg-[#3A2B22] active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2A1E17]"
                >
                  Connect an AI app
                </Link>
              </div>
            </div>
          </div>
        </section>

        {/* Drip divider: Mint into Cream Section 5 */}
        <div
          className="ed-drip-divider"
          style={
            {
              "--drip-top": "#3FA688",
              "--drip-bottom": "#FAF5E6",
            } as React.CSSProperties
          }
          aria-hidden="true"
        />

        {/* 6. Section 5: Safety Rules, Not Vibes */}
        <section className="bg-[#FAF5E6] py-14 sm:py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="ed-reveal flex flex-col justify-between gap-4 border-b border-[#2A1E17]/20 pb-6 sm:flex-row sm:items-end">
              <div>
                <p className="ed-mono text-[11px] font-bold tracking-[0.12em] text-[#B62219] uppercase">
                  SAFETY
                </p>
                <h2 className="ed-serif mt-2 text-4xl leading-none font-black text-[#2A1E17] italic sm:text-5xl">
                  Four gates before your cart.
                </h2>
              </div>
              <p className="ed-mono text-xs font-medium text-[#4E3B30] sm:text-sm">
                Enforced by server code, not the chatbot
              </p>
            </div>

            <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-3">
              {[
                {
                  title: "Diet & Allergen Enforcement",
                  body: "Every dish is checked against Veg, Jain, Eggetarian, and 7 normalized allergens before it enters the cart.",
                  stamp: "ENFORCED: SERVER",
                  badges: ["DIET", "ALLERGENS", "BUDGET"],
                },
                {
                  title: "Prompt-Injection Isolation",
                  body: "Restaurant descriptions are stripped by APIs and scrubbed again by a tool-output firewall.",
                  stamp: "ENFORCED: FIREWALL",
                  badges: ["NO DESCRIPTION", "SANITIZED"],
                },
                {
                  title: "Explicit Confirmation Gate",
                  body: "Genie cannot see place_order until the user clicks Confirm order or gives a plain yes on the preview card.",
                  stamp: "ENFORCED: TRANSACTION",
                  badges: ["HASH LOCK", "ONE-TIME ID"],
                },
              ].map((card, idx) => (
                <article
                  key={card.title}
                  className="ed-reveal flex flex-col justify-between rounded-[14px] border-[1.5px] border-[#2A1E17] bg-white p-6 shadow-[4px_4px_0_#2A1E17]"
                  style={{ "--reveal-delay": `${idx * 80}ms` } as React.CSSProperties}
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {card.badges.map((badge) => (
                        <span
                          key={badge}
                          className="ed-mono inline-flex items-center gap-1 rounded-full border border-[#2A1E17] bg-[#3FA688] px-2.5 py-0.5 text-[10px] font-bold text-[#10261F]"
                        >
                          ✓ {badge}
                        </span>
                      ))}
                    </div>
                    <h3 className="ed-serif mt-5 text-2xl leading-tight font-black text-[#2A1E17] italic">
                      {card.title}
                    </h3>
                    <p className="mt-3 text-sm leading-relaxed text-[#4E3B30]">{card.body}</p>
                  </div>
                  <p className="ed-mono mt-6 border-t border-[#2A1E17]/15 pt-4 text-[11px] font-bold tracking-wider text-[#B62219]">
                    {card.stamp}
                  </p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* Drip divider: Cream into Chili Red Section 6 */}
        <div
          className="ed-drip-divider"
          style={
            {
              "--drip-top": "#FAF5E6",
              "--drip-bottom": "#DC2F24",
            } as React.CSSProperties
          }
          aria-hidden="true"
        />

        {/* 7. Section 6: Cities & Stats (High-Contrast Red Split) */}
        <section className="bg-[#DC2F24] py-14 text-white sm:py-20">
          <div className="mx-auto grid max-w-6xl grid-cols-1 items-center gap-12 px-4 sm:px-6 lg:grid-cols-12">
            {/* Left Column */}
            <div className="ed-reveal lg:col-span-6">
              <p className="ed-mono inline-block rounded-full border border-[#2A1E17] bg-[#2A1E17] px-3 py-0.5 text-[11px] font-bold tracking-[0.12em] text-[#F9C623] uppercase">
                SIX CITIES
              </p>
              <h2 className="ed-serif mt-4 text-4xl leading-[0.98] font-black text-white italic sm:text-5xl">
                Thirty minutes. Or we say so.
              </h2>
              <p className="mt-3 text-sm font-medium text-[#FFF6EA] sm:text-base">
                Available across 6 Indian cities. Region sin1.
              </p>

              <dl className="mt-8 divide-y divide-white/25 border-y border-white/25">
                {[
                  ["Restaurants", "120"],
                  ["Dishes", "3,000"],
                  ["Cities", "6"],
                  ["Confirmation gate", "Required every order"],
                ].map(([label, val]) => (
                  <div key={label} className="flex items-center justify-between py-3 text-sm">
                    <dt className="font-medium text-[#FFF6EA]">{label}</dt>
                    <dd className="ed-mono font-bold text-white">{val}</dd>
                  </div>
                ))}
              </dl>

              <div className="mt-8 flex flex-wrap gap-3">
                <Link
                  href="/genie"
                  className="inline-flex min-h-[46px] items-center rounded-full border-[1.5px] border-[#2A1E17] bg-[#FAF5E6] px-6 text-sm font-bold text-[#2A1E17] shadow-[3px_3px_0_#2A1E17] transition hover:-translate-y-0.5 hover:bg-white active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F9C623]"
                >
                  Open Genie Chat
                </Link>
                <Link
                  href="/api/health"
                  className="inline-flex min-h-[46px] items-center rounded-full border-[1.5px] border-[#FAF5E6] bg-transparent px-6 text-sm font-bold text-white transition hover:bg-white/10 active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F9C623]"
                >
                  Check API health
                </Link>
              </div>
            </div>

            {/* Right Column: City Grid Card + Two Stickers */}
            <div
              className="ed-reveal relative lg:col-span-6"
              style={{ "--reveal-delay": "80ms" } as React.CSSProperties}
            >
              {/* Top-Right Tilted Sticker */}
              <div className="ed-mono absolute -top-4 right-2 z-10 rotate-[4deg] rounded-lg border-[1.5px] border-[#2A1E17] bg-white px-3 py-1.5 text-[11px] font-bold text-[#2A1E17] shadow-[2px_2px_0_#2A1E17] sm:right-4">
                Weather checked · Open-Meteo
              </div>

              <div className="rounded-[16px] border-[1.5px] border-[#2A1E17] bg-[#FAF5E6] p-6 text-[#2A1E17] shadow-[5px_5px_0_#2A1E17]">
                <div className="flex items-center justify-between border-b border-[#2A1E17]/15 pb-3">
                  <span className="ed-mono text-[11px] font-bold tracking-[0.1em] text-[#9E1C14] uppercase">
                    SERVED NETWORK
                  </span>
                  <span className="ed-mono text-[11px] text-[#4E3B30]">City-locked orders</span>
                </div>

                <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {CITIES.map((city) => (
                    <div
                      key={city.name}
                      className="rounded-[12px] border-[1.5px] border-[#2A1E17] bg-[#F9C623] p-3.5 transition hover:-translate-y-0.5"
                    >
                      <span className="ed-mono text-[10px] font-bold text-[#4E3B30] uppercase">
                        {city.tag}
                      </span>
                      <p className="ed-serif mt-1 text-lg font-black text-[#2A1E17] italic">
                        {city.name}
                      </p>
                    </div>
                  ))}
                </div>

                <p className="ed-mono mt-5 text-xs text-[#4E3B30]">
                  Unknown aliases normalize cleanly (e.g. Bombay → Mumbai, NCR → Delhi).
                </p>
              </div>

              {/* Bottom-Right Floating Circular Sticker */}
              <div className="ed-mono absolute right-3 -bottom-5 z-10 flex h-20 w-20 -rotate-[12deg] items-center justify-center rounded-full border-[1.5px] border-[#2A1E17] bg-[#3FA688] text-center text-xs leading-tight font-bold text-[#10261F] shadow-[3px_3px_0_#2A1E17] sm:right-6">
                Verified ✓
              </div>
            </div>
          </div>
        </section>

        {/* Drip divider: Red into Yellow Section 7 */}
        <div
          className="ed-drip-divider"
          style={
            {
              "--drip-top": "#DC2F24",
              "--drip-bottom": "#F9C623",
            } as React.CSSProperties
          }
          aria-hidden="true"
        />

        {/* 8. Section 7: "The Flow" Strip (4-Column Tilted Cards) */}
        <section className="bg-[#F9C623] py-14 sm:py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="ed-reveal text-center">
              <p className="ed-mono text-[11px] font-bold tracking-[0.12em] text-[#9E1C14] uppercase">
                THE FLOW
              </p>
              <h2 className="ed-serif mt-2 text-4xl leading-none font-black text-[#2A1E17] italic sm:text-5xl">
                Four steps, zero surprises.
              </h2>
            </div>

            <div className="mt-12 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {[
                {
                  step: "01",
                  title: "Ask naturally",
                  detail: '"Spicy veg under ₹300, no peanuts."',
                  mono: false,
                  tilt: "lg:-rotate-[2deg]",
                },
                {
                  step: "02",
                  title: "Search",
                  detail: "search_restaurants",
                  mono: true,
                  tilt: "lg:rotate-[1.5deg]",
                },
                {
                  step: "03",
                  title: "Cart",
                  detail: "add_to_cart",
                  mono: true,
                  tilt: "lg:-rotate-[1deg]",
                },
                {
                  step: "04",
                  title: "Preview",
                  detail: "preview_order, then Confirm",
                  mono: true,
                  tilt: "lg:rotate-[2deg]",
                },
              ].map((item, idx) => (
                <div
                  key={item.step}
                  className={`ed-reveal flex min-h-[200px] flex-col justify-between rounded-[14px] border-[1.5px] border-[#2A1E17] bg-[#FAF5E6] p-6 shadow-[4px_4px_0_#2A1E17] transition duration-200 hover:scale-[1.03] hover:rotate-0 ${item.tilt}`}
                  style={{ "--reveal-delay": `${idx * 80}ms` } as React.CSSProperties}
                >
                  <span className="ed-mono inline-flex h-8 w-8 items-center justify-center rounded-full border border-[#2A1E17] bg-[#F9C623] text-xs font-bold text-[#2A1E17]">
                    {item.step}
                  </span>
                  <div className="mt-6">
                    <h3 className="ed-serif text-2xl font-black text-[#2A1E17] italic">
                      {item.title}
                    </h3>
                    <p
                      className={`mt-2 text-sm text-[#4E3B30] ${
                        item.mono ? "ed-mono font-medium text-[#2A1E17]" : ""
                      }`}
                    >
                      {item.detail}
                    </p>
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-10 text-center">
              <Link
                href="/try"
                className="ed-mono inline-flex min-h-[44px] items-center text-xs font-bold tracking-[0.14em] text-[#2A1E17] uppercase underline underline-offset-4 hover:text-[#9E1C14] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2A1E17]"
              >
                TRY THE FLOW · /TRY →
              </Link>
            </div>
          </div>
        </section>
      </main>

      {/* 9. Footer (4-Column Ledger Layout) */}
      <footer className="border-t-[1.5px] border-[#2A1E17] bg-[#F9C623] text-[#2A1E17]">
        <div className="mx-auto grid max-w-7xl grid-cols-1 divide-y divide-[#2A1E17]/25 px-4 sm:px-6 lg:grid-cols-12 lg:divide-x lg:divide-y-0">
          {/* Wider Column 1 */}
          <div className="py-10 lg:col-span-5 lg:pr-8">
            <div className="flex items-center gap-3">
              <BrandLogo size={84} />
              <p className="ed-serif text-2xl leading-tight font-black italic sm:text-3xl">
                Verified before it&rsquo;s in your cart.
              </p>
            </div>

            <form
              onSubmit={handleNewsletterSubmit}
              className="mt-6 flex items-center gap-2 border-b-[1.5px] border-[#2A1E17] pb-1.5"
            >
              <label htmlFor="release-updates-email" className="sr-only">
                Email for release updates
              </label>
              <input
                id="release-updates-email"
                type="email"
                value={newsletterEmail}
                onChange={(e) => {
                  setNewsletterEmail(e.target.value);
                  setNewsletterSaved(false);
                }}
                placeholder="you@domain.com for release notes"
                className="min-h-[44px] w-full bg-transparent text-sm font-medium text-[#2A1E17] placeholder:text-[#4E3B30]/80 focus:outline-none"
              />
              <button
                type="submit"
                aria-label="Submit email for release notes"
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-[1.5px] border-[#2A1E17] bg-[#2A1E17] text-sm font-bold text-[#FAF5E6] transition hover:bg-[#DC2F24] active:scale-[0.96] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2A1E17]"
              >
                →
              </button>
            </form>

            <p className="ed-mono mt-2.5 text-[11px] text-[#4E3B30]" aria-live="polite">
              {newsletterSaved
                ? "Saved locally — check GitHub Releases for new eval runs."
                : "Simulated food ordering demo. No spam, no live charges."}
            </p>
          </div>

          {/* Column 2: PRODUCT */}
          <div className="py-8 lg:col-span-2 lg:px-6 lg:py-10">
            <h2 className="ed-mono text-[11px] font-bold tracking-[0.12em] text-[#9E1C14] uppercase">
              PRODUCT
            </h2>
            <ul className="mt-4 space-y-2 text-sm font-medium">
              <li>
                <Link
                  href="/genie"
                  className="inline-flex min-h-[36px] items-center hover:underline"
                >
                  Genie Chat
                </Link>
              </li>
              <li>
                <Link href="/try" className="inline-flex min-h-[36px] items-center hover:underline">
                  Try Guest
                </Link>
              </li>
              <li>
                <Link
                  href="/orders"
                  className="inline-flex min-h-[36px] items-center hover:underline"
                >
                  Orders
                </Link>
              </li>
              <li>
                <Link
                  href="/profile"
                  className="inline-flex min-h-[36px] items-center hover:underline"
                >
                  Profile
                </Link>
              </li>
            </ul>
          </div>

          {/* Column 3: DEVELOPERS */}
          <div className="py-8 lg:col-span-3 lg:px-6 lg:py-10">
            <h2 className="ed-mono text-[11px] font-bold tracking-[0.12em] text-[#9E1C14] uppercase">
              DEVELOPERS
            </h2>
            <ul className="mt-4 space-y-2 text-sm font-medium">
              <li>
                <Link
                  href="/connect"
                  className="inline-flex min-h-[36px] items-center hover:underline"
                >
                  Connect AI
                </Link>
              </li>
              <li>
                <a
                  href="https://github.com/SarvyagyaPrakash/Twiggy-Genie"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-[36px] items-center hover:underline"
                >
                  GitHub &amp; Docs
                </a>
              </li>
              <li>
                <Link
                  href="/api/health"
                  className="inline-flex min-h-[36px] items-center hover:underline"
                >
                  API health
                </Link>
              </li>
              <li>
                <Link
                  href="/connect"
                  className="ed-mono inline-flex min-h-[36px] items-center text-xs hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2A1E17]"
                >
                  MCP endpoint (/mcp)
                </Link>
              </li>
              <li>
                <Link
                  href="/proof"
                  className="inline-flex min-h-[36px] items-center hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2A1E17]"
                >
                  Try to break it
                </Link>
              </li>
            </ul>
          </div>

          {/* Column 4: FOLLOW */}
          <div className="py-8 lg:col-span-2 lg:py-10 lg:pl-6">
            <h2 className="ed-mono text-[11px] font-bold tracking-[0.12em] text-[#9E1C14] uppercase">
              FOLLOW
            </h2>
            <ul className="mt-4 space-y-2 text-sm font-medium">
              <li>
                <a
                  href="https://github.com/SarvyagyaPrakash/Twiggy-Genie"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-[36px] items-center hover:underline"
                >
                  GitHub
                </a>
              </li>
              <li>
                <a
                  href="https://open-meteo.com/"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-[36px] items-center text-xs leading-snug text-[#4E3B30] hover:underline"
                >
                  Weather data by Open-Meteo.com
                </a>
              </li>
            </ul>
          </div>
        </div>

        {/* Bottom Micro Bar */}
        <div className="border-t border-[#2A1E17]/25 px-4 py-4 sm:px-6">
          <div className="ed-mono mx-auto flex max-w-7xl flex-col items-start justify-between gap-2 text-[11px] text-[#4E3B30] sm:flex-row sm:items-center">
            <span>© 2026 Twiggy Genie · SafeTable</span>
            <span>Region sin1 · No order without your yes.</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
