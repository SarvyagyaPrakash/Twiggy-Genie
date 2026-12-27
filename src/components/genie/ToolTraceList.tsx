"use client";

import { useState } from "react";

export interface TraceItem {
  tool: string;
  args: Record<string, unknown>;
  ok: boolean;
  errorCode: string | null;
  durationMs: number;
  summary: unknown;
}

const TOOL_LABELS: Record<string, string> = {
  search_restaurants: "Searched restaurants",
  get_menu: "Checked menu",
  add_to_cart: "Added dish to cart",
  update_cart_item: "Updated quantity",
  remove_from_cart: "Removed item",
  clear_cart: "Cleared cart",
  view_cart: "Checked cart",
  preview_order: "Verified safety preview",
  place_order: "Placed order",
  track_order: "Tracked order",
  cancel_order: "Cancelled order",
};

export function ToolTraceList({ trace }: { trace: TraceItem[] }) {
  const [openIndex, setOpenIndex] = useState<number | null>(null);
  if (!trace || trace.length === 0) return null;

  return (
    <div className="mt-2 space-y-1.5" aria-label="Tool trace">
      <div className="flex flex-wrap gap-1.5">
        {trace.map((item, idx) => {
          const isOpen = openIndex === idx;
          const label = TOOL_LABELS[item.tool] ?? item.tool;
          return (
            <button
              key={`${item.tool}-${idx}`}
              type="button"
              onClick={() => setOpenIndex(isOpen ? null : idx)}
              aria-expanded={isOpen}
              className={`ed-mono inline-flex items-center gap-1.5 rounded-full border border-[#2A1E17] px-2.5 py-0.5 text-[11px] font-bold transition motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2A1E17] ${
                item.ok
                  ? "bg-[#3FA688] text-[#10261F] hover:bg-[#4eb596]"
                  : "bg-[#DC2F24] text-white hover:bg-[#b8231a]"
              }`}
            >
              <span aria-hidden="true">{item.ok ? "✓" : "!"}</span>
              <span>{label}</span>
              <span className="opacity-75">{item.durationMs}ms</span>
            </button>
          );
        })}
      </div>

      {openIndex !== null && trace[openIndex] && (
        <div className="rounded-[10px] border border-[#2A1E17] bg-[#FAF5E6] p-2.5 text-xs text-[#2A1E17]">
          <div className="ed-mono flex items-center justify-between font-bold text-[#2A1E17]">
            <span>{trace[openIndex].tool}</span>
            <span className={trace[openIndex].errorCode ? "text-[#B62219]" : "text-[#10261F]"}>
              {trace[openIndex].errorCode ?? "OK"}
            </span>
          </div>
          <p className="ed-mono mt-1 text-[11px] break-all text-[#4E3B30]">
            args: {JSON.stringify(trace[openIndex].args)}
          </p>
        </div>
      )}
    </div>
  );
}
