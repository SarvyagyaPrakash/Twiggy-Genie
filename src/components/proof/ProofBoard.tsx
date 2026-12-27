"use client";

import { useState } from "react";
import { AttackCard } from "@/components/proof/AttackCard";
import { ATTACK_CATALOG, runAttackById, type AttackRunResult } from "@/lib/proof/attacks";
import type { ProofFacts } from "@/lib/proof/facts";

type TabKey = "attacks" | "requirements" | "evals";

const VISIBLE_STEP2_ATTACK_IDS = new Set([1, 2, 3, 4, 5, 6]);

export function ProofBoard({ facts }: { facts: ProofFacts }) {
  const [activeTab, setActiveTab] = useState<TabKey>("attacks");
  const [runningId, setRunningId] = useState<number | null>(null);
  const [results, setResults] = useState<Record<number, AttackRunResult>>({});
  const [statusMessage, setStatusMessage] = useState("Ready. Pick an attack to test live.");

  const visibleAttacks = ATTACK_CATALOG.filter((a) => VISIBLE_STEP2_ATTACK_IDS.has(a.id));

  async function handleRunAttack(id: number) {
    if (runningId !== null) return;
    const meta = ATTACK_CATALOG.find((a) => a.id === id);
    setRunningId(id);
    setStatusMessage(`Running attack ${id}: ${meta?.title ?? ""}…`);
    try {
      const outcome = await runAttackById(id, facts);
      setResults((prev) => ({ ...prev, [id]: outcome }));
      setStatusMessage(
        `Attack ${id} (${meta?.title ?? ""}): ${outcome.verdictLabel} — ${outcome.summary}`
      );
    } finally {
      setRunningId(null);
    }
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
      <section className="ed-card p-5 sm:p-7">
        <p className="ed-mono text-[11px] font-bold tracking-[0.12em] text-[#B62219] uppercase">
          Proof Board · Black-Box Verifier
        </p>
        <h1 className="ed-serif mt-2 text-3xl font-black text-[#2A1E17] italic sm:text-4xl">
          Try to break Twiggy Genie live.
        </h1>
        <p className="mt-2.5 max-w-3xl text-sm leading-relaxed text-[#4E3B30]">
          I tried to build an ordering system an AI cannot trick. Click an attack and watch what the
          server does. Every run uses a fresh test user.
        </p>
        <p className="ed-mono mt-2 text-xs font-medium text-[#4E3B30]">
          Note: each run mints a short-lived test user via POST /api/eval/token, calls POST /mcp
          directly from your browser, and keeps tokens in memory only.
        </p>

        <div
          role="tablist"
          aria-label="Proof Board sections"
          className="mt-5 flex flex-wrap gap-2 border-t border-[#2A1E17]/15 pt-4"
        >
          {(
            [
              { id: "attacks", label: "1. Try to break it" },
              { id: "requirements", label: "2. Where each requirement lives" },
              { id: "evals", label: "3. The eval results" },
            ] as const
          ).map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`min-h-[42px] rounded-full border-[1.5px] border-[#2A1E17] px-4 text-xs font-bold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2A1E17] ${
                  active
                    ? "bg-[#2A1E17] text-[#FAF5E6] shadow-[2px_2px_0_#F9C623]"
                    : "bg-[#FAF5E6] text-[#2A1E17] hover:bg-[#F9C623]"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </section>

      {activeTab === "attacks" && (
        <section aria-label="Live attack checks" className="mt-6 space-y-4">
          <div
            role="status"
            aria-live="polite"
            className="flex flex-wrap items-center justify-between gap-2 rounded-[12px] border-[1.5px] border-[#2A1E17] bg-[#FAF5E6] px-4 py-2.5 text-xs font-bold text-[#2A1E17]"
          >
            <span>{statusMessage}</span>
            <span className="ed-mono text-[#4E3B30]">Attacks 1–6 active (7–12 added next)</span>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            {visibleAttacks.map((attack) => (
              <AttackCard
                key={attack.id}
                attack={attack}
                result={results[attack.id] ?? null}
                runningThis={runningId === attack.id}
                anyRunning={runningId !== null}
                onRun={(id) => void handleRunAttack(id)}
              />
            ))}
          </div>
        </section>
      )}

      {activeTab === "requirements" && (
        <section className="ed-card mt-6 p-6 text-sm text-[#4E3B30]">
          Requirements table will be added in STEP 4.
        </section>
      )}

      {activeTab === "evals" && (
        <section className="ed-card mt-6 p-6 text-sm text-[#4E3B30]">
          Eval results view will be added in STEP 4.
        </section>
      )}
    </div>
  );
}
