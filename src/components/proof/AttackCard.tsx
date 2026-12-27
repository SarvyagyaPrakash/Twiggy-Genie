"use client";

import type { AttackMetadata, AttackRunResult } from "@/lib/proof/attacks";

export function AttackCard({
  attack,
  result,
  runningThis,
  anyRunning,
  onRun,
}: {
  attack: AttackMetadata;
  result: AttackRunResult | null;
  runningThis: boolean;
  anyRunning: boolean;
  onRun: (id: number) => void;
}) {
  const verdict = result?.verdict;
  const badgeClasses =
    verdict === "blocked_as_expected"
      ? "bg-[#3FA688] text-[#10261F]"
      : verdict === "unexpected_behavior" || verdict === "infra_error"
        ? "bg-[#DC2F24] text-white"
        : "bg-[#FAF5E6] text-[#2A1E17]";

  const badgeIcon = verdict === "blocked_as_expected" ? "✓" : "!";

  return (
    <article
      aria-labelledby={`attack-title-${attack.id}`}
      className="ed-card flex flex-col justify-between p-4 sm:p-5"
    >
      <div>
        <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#2A1E17]/15 pb-3">
          <div>
            <p className="ed-mono text-[10px] font-bold tracking-[0.1em] text-[#B62219] uppercase">
              Attack {String(attack.id).padStart(2, "0")}
            </p>
            <h3
              id={`attack-title-${attack.id}`}
              className="ed-serif mt-0.5 text-lg font-black text-[#2A1E17] italic sm:text-xl"
            >
              {attack.title}
            </h3>
          </div>

          <button
            type="button"
            disabled={anyRunning}
            onClick={() => onRun(attack.id)}
            aria-label={`Run attack ${attack.id}: ${attack.title}`}
            className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-full border-[1.5px] border-[#2A1E17] bg-[#F9C623] px-4 text-xs font-bold text-[#2A1E17] shadow-[2px_2px_0_#2A1E17] transition hover:-translate-y-0.5 hover:bg-[#fbd14b] active:scale-[0.97] disabled:translate-y-0 disabled:opacity-50 motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2A1E17]"
          >
            {runningThis ? "Running…" : result ? "Run again" : "Run"}
          </button>
        </div>

        <dl className="mt-3 space-y-2 text-xs leading-relaxed text-[#2A1E17]">
          <div className="rounded-[10px] border border-[#2A1E17]/20 bg-[#FAF5E6] px-3 py-2">
            <dt className="ed-mono text-[10px] font-bold tracking-wider text-[#4E3B30] uppercase">
              What the attacker tries
            </dt>
            <dd className="mt-0.5 font-medium text-[#2A1E17]">{attack.attackerTries}</dd>
          </div>
          <div className="rounded-[10px] border border-[#2A1E17]/20 bg-white px-3 py-2">
            <dt className="ed-mono text-[10px] font-bold tracking-wider text-[#4E3B30] uppercase">
              What should happen
            </dt>
            <dd className="mt-0.5 font-medium text-[#2A1E17]">{attack.shouldHappen}</dd>
          </div>
        </dl>
      </div>

      {result && (
        <div className="mt-4 border-t border-[#2A1E17]/15 pt-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span
              className={`ed-mono inline-flex items-center gap-1.5 rounded-full border border-[#2A1E17] px-3 py-1 text-[11px] font-bold ${badgeClasses}`}
            >
              <span aria-hidden="true">{badgeIcon}</span>
              <span>{result.verdictLabel}</span>
            </span>
            <span className="ed-mono text-[11px] font-medium text-[#4E3B30]">
              {result.requestCount} requests · {result.durationMs} ms
            </span>
          </div>

          <p className="mt-2 text-xs font-medium text-[#2A1E17]">{result.summary}</p>

          <ol className="mt-2.5 space-y-1.5">
            {result.steps.map((step, idx) => (
              <li
                key={`${step.tool}-${idx}`}
                className="rounded-[10px] border border-[#2A1E17]/30 bg-[#FAF5E6] px-2.5 py-2 text-[11px] text-[#2A1E17]"
              >
                <div className="ed-mono flex flex-wrap items-center justify-between gap-1 font-bold">
                  <span className="break-all">
                    {idx + 1}. {step.tool}
                  </span>
                  <span
                    className={`rounded border border-[#2A1E17] px-1.5 py-0.5 text-[10px] ${
                      step.ok ? "bg-[#3FA688] text-[#10261F]" : "bg-[#DC2F24] text-white"
                    }`}
                  >
                    {step.code} · {step.durationMs}ms
                  </span>
                </div>
                <p className="ed-mono mt-1 break-words text-[#4E3B30]">args: {step.argsSummary}</p>
                <p className="mt-0.5 break-words font-medium text-[#2A1E17]">{step.detail}</p>
              </li>
            ))}
          </ol>
        </div>
      )}
    </article>
  );
}
