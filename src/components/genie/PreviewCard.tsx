"use client";

export interface PreviewCardData {
  confirmation_id: string;
  restaurant?: { name?: string; city?: string };
  items?: Array<{
    dish_id: string;
    name: string;
    quantity: number;
    line_total: number;
    eater_id?: string | null;
    eater_name?: string;
  }>;
  total: number;
  eta_minutes: number;
  eta_estimated?: boolean;
  safety_receipt?: {
    all_passed: boolean;
    rules?: Array<{ rule: string; ok: boolean; message: string }>;
  };
  warnings?: string[];
}

export function PreviewCard({
  preview,
  confirming,
  confirmedOrderId,
  onConfirm,
  onChangeSomething,
}: {
  preview: PreviewCardData;
  confirming: boolean;
  confirmedOrderId: string | null;
  onConfirm: (confirmationId: string) => void;
  onChangeSomething: () => void;
}) {
  const rules = preview.safety_receipt?.rules ?? [];
  const items = preview.items ?? [];

  return (
    <div className="mt-3 rounded-xl border border-teal-200 bg-white p-4 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
        <div>
          <p className="text-xs font-semibold tracking-wide text-teal-800 uppercase">
            Order Preview
          </p>
          <p className="text-sm font-semibold text-slate-900">
            {preview.restaurant?.name ?? "Selected restaurant"}
          </p>
        </div>
        <span className="rounded-full bg-teal-50 px-2.5 py-0.5 text-xs font-semibold text-teal-900">
          ₹{preview.total} · {preview.eta_minutes}m{preview.eta_estimated ? " (est)" : ""}
        </span>
      </div>

      {items.length > 0 && (
        <ul className="mt-2.5 space-y-1 text-xs text-slate-700">
          {items.map((it) => (
            <li
              key={`${it.dish_id}-${it.eater_id ?? "shared"}`}
              className="flex justify-between gap-2"
            >
              <span>
                {it.quantity} × {it.name}
                {it.eater_name ? (
                  <span className="ml-1 text-[11px] text-slate-500">({it.eater_name})</span>
                ) : null}
              </span>
              <span className="font-medium">₹{it.line_total}</span>
            </li>
          ))}
        </ul>
      )}

      {rules.length > 0 && (
        <div className="mt-3 rounded-lg bg-slate-50 p-2.5">
          <p className="text-[11px] font-semibold tracking-wide text-slate-600 uppercase">
            Safety Receipt
          </p>
          <ul className="mt-1.5 space-y-1 text-xs">
            {rules.map((r) => (
              <li key={r.rule} className={r.ok ? "text-teal-800" : "font-medium text-rose-700"}>
                {r.ok ? "PASS" : "FAIL"} · {r.message}
              </li>
            ))}
          </ul>
        </div>
      )}

      {preview.warnings && preview.warnings.length > 0 && (
        <ul className="mt-2 space-y-1 text-xs text-amber-800">
          {preview.warnings.map((w) => (
            <li key={w}>Warning: {w}</li>
          ))}
        </ul>
      )}

      {confirmedOrderId ? (
        <p className="mt-3 rounded-lg bg-teal-50 px-3 py-2 text-xs font-semibold text-teal-900">
          Confirmed and placed! Order ID: {confirmedOrderId}
        </p>
      ) : (
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            disabled={confirming}
            onClick={() => onConfirm(preview.confirmation_id)}
            className="rounded-lg bg-teal-700 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-teal-800 disabled:opacity-50 motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
          >
            {confirming ? "Placing..." : "Confirm order"}
          </button>
          <button
            type="button"
            disabled={confirming}
            onClick={onChangeSomething}
            className="rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
          >
            Change something
          </button>
        </div>
      )}
    </div>
  );
}
