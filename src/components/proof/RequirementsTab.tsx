"use client";

import Link from "next/link";
import { REQUIREMENT_ROWS, type RequirementStatus } from "@/lib/proof/requirements";

function statusStyle(status: RequirementStatus): string {
  if (status === "Working") return "bg-[#3FA688] text-[#10261F]";
  if (status === "Partly tested") return "bg-[#F9C623] text-[#2A1E17]";
  return "bg-[#DC2F24] text-white";
}

function statusIcon(status: RequirementStatus): string {
  if (status === "Working") return "✓";
  if (status === "Partly tested") return "~";
  return "!";
}

export function RequirementsTab({
  onSwitchTab,
}: {
  onSwitchTab: (tab: "attacks" | "evals") => void;
}) {
  return (
    <section aria-label="Where each requirement lives" className="mt-6 space-y-4">
      <div className="ed-card p-5">
        <h2 className="ed-serif text-xl font-black text-[#2A1E17] italic">
          Where each requirement lives
        </h2>
        <p className="mt-1 text-xs leading-relaxed text-[#4E3B30]">
          Every mandatory rule (M1–M6), graded extra (G1–G3), bonus feature, and required route/tool
          name mapped to its README status, live page, and exact source files.
        </p>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[680px] border-collapse text-left text-xs">
            <thead>
              <tr className="ed-mono border-b-[1.5px] border-[#2A1E17] text-[11px] font-bold text-[#2A1E17] uppercase">
                <th className="py-2.5 pr-3">Req</th>
                <th className="py-2.5 pr-3">Requirement (plain words)</th>
                <th className="py-2.5 pr-3">Status</th>
                <th className="py-2.5 pr-3">See it live</th>
                <th className="py-2.5">In the code</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#2A1E17]/15">
              {REQUIREMENT_ROWS.map((row) => {
                const isTabJump = row.liveHref.startsWith("#");
                return (
                  <tr key={row.code} className="align-top">
                    <td className="ed-mono py-3 pr-3 font-bold whitespace-nowrap text-[#B62219]">
                      {row.code}
                    </td>
                    <td className="py-3 pr-3 text-[#2A1E17]">
                      <p className="font-semibold">{row.requirement}</p>
                      <p className="mt-0.5 text-[11px] text-[#4E3B30]">{row.statusNote}</p>
                    </td>
                    <td className="py-3 pr-3 whitespace-nowrap">
                      <span
                        className={`ed-mono inline-flex items-center gap-1 rounded-full border border-[#2A1E17] px-2.5 py-0.5 text-[11px] font-bold ${statusStyle(row.status)}`}
                      >
                        <span aria-hidden="true">{statusIcon(row.status)}</span>
                        <span>{row.status}</span>
                      </span>
                    </td>
                    <td className="py-3 pr-3 whitespace-nowrap">
                      {isTabJump ? (
                        <button
                          type="button"
                          onClick={() =>
                            onSwitchTab(row.liveHref === "#evals" ? "evals" : "attacks")
                          }
                          className="rounded-full border border-[#2A1E17] bg-[#FAF5E6] px-3 py-1 text-[11px] font-bold text-[#2A1E17] transition hover:bg-[#F9C623] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2A1E17]"
                        >
                          {row.liveLabel} →
                        </button>
                      ) : (
                        <Link
                          href={row.liveHref}
                          className="inline-block rounded-full border border-[#2A1E17] bg-[#FAF5E6] px-3 py-1 text-[11px] font-bold text-[#2A1E17] transition hover:bg-[#F9C623] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2A1E17]"
                        >
                          {row.liveLabel} →
                        </Link>
                      )}
                    </td>
                    <td className="ed-mono py-3 text-[11px] text-[#4E3B30]">
                      <ul className="space-y-0.5">
                        {row.codePaths.map((p) => (
                          <li key={p} className="break-all">
                            {p}
                          </li>
                        ))}
                      </ul>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
