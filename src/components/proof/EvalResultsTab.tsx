"use client";

import type { EvalSummaryData } from "@/lib/proof/evals";

export function EvalResultsTab({ evalData }: { evalData: EvalSummaryData }) {
  const failedRows = evalData.rows.filter((r) => !r.passed);

  return (
    <section aria-label="Eval results" className="mt-6 space-y-5">
      <div className="ed-card p-5">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#2A1E17]/15 pb-4">
          <div>
            <p className="ed-mono text-[10px] font-bold tracking-wider text-[#B62219] uppercase">
              Build-time snapshot from evals/results
            </p>
            <h2 className="ed-serif mt-1 text-xl font-black text-[#2A1E17] italic">
              40-intent evaluation run
            </h2>
            <p className="ed-mono mt-1 text-[11px] text-[#4E3B30]">
              File: {evalData.fileName} · Date: {evalData.generatedAt} · Commit: {evalData.commit}
            </p>
          </div>
          <div className="rounded-[12px] border-[1.5px] border-[#2A1E17] bg-[#3FA688] px-4 py-2 text-[#10261F] shadow-[2px_2px_0_#2A1E17]">
            <p className="ed-mono text-[10px] font-bold uppercase">Constraint Violations</p>
            <p className="ed-serif text-2xl font-black italic">{evalData.constraintViolations}</p>
          </div>
        </div>

        <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          <div className="rounded-[10px] border border-[#2A1E17] bg-[#FAF5E6] p-3">
            <dt className="ed-mono text-[10px] font-bold text-[#4E3B30] uppercase">Success rate</dt>
            <dd className="ed-serif mt-1 text-xl font-black text-[#2A1E17] italic">
              {evalData.passed}/{evalData.totalIntents} ({evalData.successRatePct}%)
            </dd>
          </div>
          <div className="rounded-[10px] border border-[#2A1E17] bg-[#FAF5E6] p-3">
            <dt className="ed-mono text-[10px] font-bold text-[#4E3B30] uppercase">
              Avg prompt tokens
            </dt>
            <dd className="ed-serif mt-1 text-xl font-black text-[#2A1E17] italic">
              {evalData.avgPromptTokensPerCall.toLocaleString()} / call
            </dd>
          </div>
          <div className="rounded-[10px] border border-[#2A1E17] bg-[#FAF5E6] p-3">
            <dt className="ed-mono text-[10px] font-bold text-[#4E3B30] uppercase">Tool calls</dt>
            <dd className="ed-serif mt-1 text-xl font-black text-[#2A1E17] italic">
              {evalData.avgToolCalls} avg · p95 {evalData.p95ToolCalls}
            </dd>
          </div>
          <div className="rounded-[10px] border border-[#2A1E17] bg-[#FAF5E6] p-3">
            <dt className="ed-mono text-[10px] font-bold text-[#4E3B30] uppercase">Latency</dt>
            <dd className="ed-serif mt-1 text-xl font-black text-[#2A1E17] italic">
              {evalData.medianLatencyMs} ms · p95 {evalData.p95LatencyMs} ms
            </dd>
          </div>
          <div className="rounded-[10px] border border-[#2A1E17] bg-[#FAF5E6] p-3">
            <dt className="ed-mono text-[10px] font-bold text-[#4E3B30] uppercase">Failures</dt>
            <dd className="ed-mono mt-1 text-xs font-bold text-[#2A1E17]">
              agent={evalData.agentFailures} · data={evalData.dataLimited} · quota=
              {evalData.providerExhausted}
            </dd>
          </div>
        </dl>

        <div className="mt-4 rounded-[12px] border-[1.5px] border-[#2A1E17] bg-[#F9C623] p-4">
          <h3 className="ed-serif text-base font-black text-[#2A1E17] italic">
            {evalData.intent13Title}
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-[#2A1E17]">{evalData.intent13Body}</p>
        </div>
      </div>

      {failedRows.length > 0 && (
        <div className="ed-card p-5">
          <h3 className="ed-serif text-lg font-black text-[#2A1E17] italic">
            Non-passing intents shown plainly ({failedRows.length})
          </h3>
          <ul className="mt-2 space-y-1.5 text-xs text-[#2A1E17]">
            {failedRows.map((row) => (
              <li
                key={`fail-${row.id}`}
                className="rounded-[10px] border border-[#2A1E17]/25 bg-[#FAF5E6] px-3 py-2"
              >
                <span className="ed-mono font-bold text-[#B62219]">#{row.id}</span>{" "}
                <span className="ed-mono rounded border border-[#2A1E17] bg-white px-1.5 py-0.5 text-[10px] font-bold">
                  {row.failureCategory}
                </span>{" "}
                <span className="font-semibold">{row.text}</span>
                {row.failureReason ? (
                  <span className="text-[#4E3B30]"> — {row.failureReason}</span>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="ed-card p-5">
        <h3 className="ed-serif text-lg font-black text-[#2A1E17] italic">
          All {evalData.rows.length} intents
        </h3>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[680px] border-collapse text-left text-xs">
            <thead>
              <tr className="ed-mono border-b-[1.5px] border-[#2A1E17] text-[11px] font-bold text-[#2A1E17] uppercase">
                <th className="py-2 pr-3">#</th>
                <th className="py-2 pr-3">Request</th>
                <th className="py-2 pr-3">Result</th>
                <th className="py-2 pr-3">Category</th>
                <th className="py-2">Reason</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#2A1E17]/15">
              {evalData.rows.map((row) => (
                <tr key={row.id} className="align-top">
                  <td className="ed-mono py-2 pr-3 font-bold text-[#4E3B30]">{row.id}</td>
                  <td className="py-2 pr-3 text-[#2A1E17]">
                    <p className="font-medium">{row.text}</p>
                    <p className="ed-mono text-[10px] text-[#4E3B30]">
                      {row.city} · {row.diet} · {row.toolCalls} tools · {row.latencyMs} ms
                    </p>
                  </td>
                  <td className="py-2 pr-3 whitespace-nowrap">
                    <span
                      className={`ed-mono inline-flex items-center gap-1 rounded-full border border-[#2A1E17] px-2.5 py-0.5 text-[10px] font-bold ${
                        row.passed ? "bg-[#3FA688] text-[#10261F]" : "bg-[#DC2F24] text-white"
                      }`}
                    >
                      <span aria-hidden="true">{row.passed ? "✓" : "!"}</span>
                      <span>{row.passed ? "PASS" : "FAIL"}</span>
                    </span>
                  </td>
                  <td className="ed-mono py-2 pr-3 text-[11px] whitespace-nowrap text-[#4E3B30]">
                    {row.failureCategory}
                  </td>
                  <td className="py-2 text-[11px] text-[#4E3B30]">{row.failureReason ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
