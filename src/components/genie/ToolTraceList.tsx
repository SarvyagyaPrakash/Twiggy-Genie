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
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium transition motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 ${
                item.ok
                  ? "border-teal-200 bg-teal-50 text-teal-900 hover:bg-teal-100"
                  : "border-rose-200 bg-rose-50 text-rose-900 hover:bg-rose-100"
              }`}
            >
              <span aria-hidden="true">{item.ok ? "✓" : "!"}</span>
              <span>{label}</span>
              <span className="text-[11px] opacity-75">{item.durationMs}ms</span>
            </button>
          );
        })}
      </div>

      {openIndex !== null && trace[openIndex] && (
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-xs text-slate-700">
          <div className="flex items-center justify-between font-semibold text-slate-800">
            <span>{trace[openIndex].tool}</span>
            <span>{trace[openIndex].errorCode ?? "OK"}</span>
          </div>
          <p className="mt-1 font-mono text-[11px] break-all text-slate-600">
            args: {JSON.stringify(trace[openIndex].args)}
          </p>
        </div>
      )}
    </div>
  );
}
