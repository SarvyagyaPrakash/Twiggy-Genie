"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AttackCard } from "@/components/proof/AttackCard";
import { ATTACK_CATALOG, runAttackById, type AttackRunResult } from "@/lib/proof/attacks";
import type { EvalSummaryData } from "@/lib/proof/evals";
import type { ProofFacts } from "@/lib/proof/facts";
import { EvalResultsTab } from "@/components/proof/EvalResultsTab";
import { RequirementsTab } from "@/components/proof/RequirementsTab";

type TabKey = "attacks" | "requirements" | "evals";

const TAB_ORDER: readonly TabKey[] = ["attacks", "requirements", "evals"];

interface RunAllSummary {
  blocked: number;
  failed: number;
  infraErrors: number;
  total: number;
  totalRequests: number;
  durationSec: string;
}

export function ProofBoard({ facts, evalData }: { facts: ProofFacts; evalData: EvalSummaryData }) {
  const [activeTab, setActiveTab] = useState<TabKey>("attacks");
  const [runningId, setRunningId] = useState<number | null>(null);
  const [runningAll, setRunningAll] = useState(false);
  const [results, setResults] = useState<Record<number, AttackRunResult>>({});
  const [runAllSummary, setRunAllSummary] = useState<RunAllSummary | null>(null);
  const [statusMessage, setStatusMessage] = useState(
    "Ready. Pick any attack or click Run all to test all 12."
  );

  const anyRunning = runningId !== null || runningAll;
  const runningRef = useRef(false);
  const autorunDoneRef = useRef(false);

  async function handleRunAttack(id: number) {
    if (runningRef.current) return;
    const meta = ATTACK_CATALOG.find((a) => a.id === id);
    runningRef.current = true;
    setRunningId(id);
    setRunAllSummary(null);
    setStatusMessage(`Running attack ${id}: ${meta?.title ?? ""}…`);
    try {
      const outcome = await runAttackById(id, facts);
      setResults((prev) => ({ ...prev, [id]: outcome }));
      setStatusMessage(
        `Attack ${id} (${meta?.title ?? ""}): ${outcome.verdictLabel} — ${outcome.summary}`
      );
    } finally {
      runningRef.current = false;
      setRunningId(null);
    }
  }

  const handleRunAll = useCallback(async () => {
    if (runningRef.current) return;
    const started = performance.now();
    runningRef.current = true;
    setRunningAll(true);
    setRunAllSummary(null);
    let blocked = 0;
    let failed = 0;
    let infraErrors = 0;
    let totalRequests = 0;

    try {
      for (let i = 0; i < ATTACK_CATALOG.length; i += 1) {
        const attack = ATTACK_CATALOG[i];
        setRunningId(attack.id);
        setStatusMessage(`Running ${i + 1} of ${ATTACK_CATALOG.length}: ${attack.title}…`);
        const outcome = await runAttackById(attack.id, facts);
        setResults((prev) => ({ ...prev, [attack.id]: outcome }));
        totalRequests += outcome.requestCount;
        if (outcome.verdict === "blocked_as_expected") blocked += 1;
        else if (outcome.verdict === "infra_error") infraErrors += 1;
        else failed += 1;

        if (i + 1 < ATTACK_CATALOG.length) {
          await new Promise((r) => setTimeout(r, 120));
        }
      }

      const durationSec = ((performance.now() - started) / 1000).toFixed(1);
      const summary: RunAllSummary = {
        blocked,
        failed,
        infraErrors,
        total: ATTACK_CATALOG.length,
        totalRequests,
        durationSec,
      };
      setRunAllSummary(summary);
      setStatusMessage(
        `${blocked} of ${summary.total} attacks blocked, run just now, ${durationSec} seconds (${totalRequests} requests).`
      );
    } finally {
      runningRef.current = false;
      setRunningId(null);
      setRunningAll(false);
    }
  }, [facts]);

  useEffect(() => {
    if (autorunDoneRef.current) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("autorun") === "1") {
      autorunDoneRef.current = true;
      const timer = setTimeout(() => {
        void handleRunAll();
      }, 120);
      return () => clearTimeout(timer);
    }
  }, [handleRunAll]);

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
          Note: this runs against the real server and creates short-lived test users via POST
          /api/eval/token, calls POST /mcp from your browser, and keeps tokens in memory only.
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
                id={`proof-tab-${tab.id}`}
                role="tab"
                type="button"
                aria-selected={active}
                aria-controls={`proof-panel-${tab.id}`}
                tabIndex={active ? 0 : -1}
                onClick={() => setActiveTab(tab.id)}
                onKeyDown={(e) => {
                  const curIdx = TAB_ORDER.indexOf(tab.id);
                  if (e.key === "ArrowRight") {
                    e.preventDefault();
                    const nextId = TAB_ORDER[(curIdx + 1) % TAB_ORDER.length];
                    setActiveTab(nextId);
                    document.getElementById(`proof-tab-${nextId}`)?.focus();
                  } else if (e.key === "ArrowLeft") {
                    e.preventDefault();
                    const prevId = TAB_ORDER[(curIdx - 1 + TAB_ORDER.length) % TAB_ORDER.length];
                    setActiveTab(prevId);
                    document.getElementById(`proof-tab-${prevId}`)?.focus();
                  }
                }}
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
        <section
          id="proof-panel-attacks"
          role="tabpanel"
          aria-labelledby="proof-tab-attacks"
          className="mt-6 space-y-4"
        >
          <div className="ed-card flex flex-wrap items-center justify-between gap-3 p-4">
            <div role="status" aria-live="polite" className="min-w-0 flex-1">
              {runAllSummary ? (
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`ed-mono inline-flex items-center gap-1.5 rounded-full border border-[#2A1E17] px-3 py-1 text-xs font-bold ${
                      runAllSummary.blocked === runAllSummary.total
                        ? "bg-[#3FA688] text-[#10261F]"
                        : "bg-[#DC2F24] text-white"
                    }`}
                  >
                    <span aria-hidden="true">
                      {runAllSummary.blocked === runAllSummary.total ? "✓" : "!"}
                    </span>
                    <span>
                      {runAllSummary.blocked} of {runAllSummary.total} attacks blocked
                    </span>
                  </span>
                  <span className="text-xs font-semibold text-[#2A1E17]">
                    run just now, {runAllSummary.durationSec} seconds ·{" "}
                    {runAllSummary.totalRequests} requests
                    {runAllSummary.failed > 0 ? ` · ${runAllSummary.failed} failed` : ""}
                    {runAllSummary.infraErrors > 0
                      ? ` · ${runAllSummary.infraErrors} network/rate error(s)`
                      : ""}
                  </span>
                </div>
              ) : (
                <p className="text-xs font-bold text-[#2A1E17]">{statusMessage}</p>
              )}
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-2">
              {Object.keys(results).length > 0 && (
                <button
                  type="button"
                  disabled={anyRunning}
                  onClick={() => {
                    setResults({});
                    setRunAllSummary(null);
                    setStatusMessage("Ready. Pick any attack or click Run all to test all 12.");
                  }}
                  className="min-h-[42px] rounded-full border-[1.5px] border-[#2A1E17] bg-[#FAF5E6] px-4 text-xs font-bold text-[#2A1E17] transition hover:bg-white disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2A1E17]"
                >
                  Clear
                </button>
              )}
              <button
                type="button"
                disabled={anyRunning}
                onClick={() => void handleRunAll()}
                className="min-h-[42px] rounded-full border-[1.5px] border-[#2A1E17] bg-[#2A1E17] px-5 text-xs font-bold text-[#FAF5E6] shadow-[2px_2px_0_#F9C623] transition hover:-translate-y-0.5 hover:bg-[#3C2B22] active:scale-[0.97] disabled:translate-y-0 disabled:opacity-50 motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2A1E17]"
              >
                {runningAll ? "Running all 12…" : "Run all"}
              </button>
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            {ATTACK_CATALOG.map((attack) => (
              <AttackCard
                key={attack.id}
                attack={attack}
                result={results[attack.id] ?? null}
                runningThis={runningId === attack.id}
                anyRunning={anyRunning}
                onRun={(id) => void handleRunAttack(id)}
              />
            ))}
          </div>
        </section>
      )}

      {activeTab === "requirements" && (
        <div id="proof-panel-requirements" role="tabpanel" aria-labelledby="proof-tab-requirements">
          <RequirementsTab onSwitchTab={(tab) => setActiveTab(tab)} />
        </div>
      )}

      {activeTab === "evals" && (
        <div id="proof-panel-evals" role="tabpanel" aria-labelledby="proof-tab-evals">
          <EvalResultsTab evalData={evalData} />
        </div>
      )}
    </div>
  );
}
