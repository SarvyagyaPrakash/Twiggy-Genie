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
  superseded = false,
  error = null,
  onConfirm,
  onChangeSomething,
}: {
  preview: PreviewCardData;
  confirming: boolean;
  confirmedOrderId: string | null;
  superseded?: boolean;
  error?: string | null;
  onConfirm: (confirmationId: string) => void;
  onChangeSomething: () => void;
}) {
  const rules = preview.safety_receipt?.rules ?? [];
  const items = preview.items ?? [];

  return (
    <div className="mt-3 rounded-[14px] border-[1.5px] border-[#2A1E17] bg-[#FAF5E6] p-4 shadow-[3px_3px_0_#2A1E17]">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2A1E17]/15 pb-2.5">
        <div>
          <p className="ed-mono text-[10px] font-bold tracking-wider text-[#B62219] uppercase">
            Order Preview
          </p>
          <p className="ed-serif text-base font-black text-[#2A1E17] italic">
            {preview.restaurant?.name ?? "Selected restaurant"}
          </p>
        </div>
        <span className="ed-mono rounded-full border border-[#2A1E17] bg-[#F9C623] px-3 py-0.5 text-xs font-bold text-[#2A1E17]">
          ₹{preview.total} · {preview.eta_minutes}m{preview.eta_estimated ? " (est)" : ""}
        </span>
      </div>

      {items.length > 0 && (
        <ul className="mt-2.5 space-y-1 text-xs text-[#2A1E17]">
          {items.map((it) => (
            <li
              key={`${it.dish_id}-${it.eater_id ?? "shared"}`}
              className="flex justify-between gap-2"
            >
              <span>
                {it.quantity} × {it.name}
                {it.eater_name ? (
                  <span className="ml-1 text-[11px] text-[#4E3B30]">({it.eater_name})</span>
                ) : null}
              </span>
              <span className="ed-mono font-bold">₹{it.line_total}</span>
            </li>
          ))}
        </ul>
      )}

      {rules.length > 0 && (
        <div className="mt-3 rounded-[10px] border border-[#2A1E17] bg-white p-2.5">
          <p className="ed-mono text-[10px] font-bold tracking-wider text-[#2A1E17] uppercase">
            Safety Receipt
          </p>
          <ul className="ed-mono mt-1.5 space-y-1 text-[11px]">
            {rules.map((r) => (
              <li
                key={r.rule}
                className={r.ok ? "font-bold text-[#10261F]" : "font-bold text-[#B62219]"}
              >
                <span
                  className={`mr-1.5 inline-block rounded px-1 py-0.2 ${
                    r.ok ? "bg-[#3FA688] text-[#10261F]" : "bg-[#DC2F24] text-white"
                  }`}
                >
                  {r.ok ? "PASS" : "FAIL"}
                </span>
                {r.message}
              </li>
            ))}
          </ul>
        </div>
      )}

      {preview.warnings && preview.warnings.length > 0 && (
        <ul className="mt-2 space-y-1 text-xs font-medium text-[#9E1C14]">
          {preview.warnings.map((w) => (
            <li key={w}>Warning: {w}</li>
          ))}
        </ul>
      )}

      {confirmedOrderId ? (
        <p className="ed-mono mt-3 rounded-[10px] border border-[#2A1E17] bg-[#3FA688] px-3 py-2 text-xs font-bold text-[#10261F]">
          Confirmed and placed! Order ID: {confirmedOrderId}
        </p>
      ) : superseded ? (
        <p className="ed-mono mt-3 rounded-[10px] border border-[#2A1E17]/40 bg-white px-3 py-2 text-xs font-bold text-[#4E3B30]">
          Superseded by a newer preview below.
        </p>
      ) : (
        <div className="mt-3 space-y-2">
          {error && (
            <p
              role="alert"
              className="rounded-[10px] border border-[#2A1E17] bg-[#DC2F24] px-3 py-2 text-xs font-bold text-white"
            >
              {error}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={confirming}
              onClick={() => onConfirm(preview.confirmation_id)}
              className="rounded-full border-[1.5px] border-[#2A1E17] bg-[#2A1E17] px-4 py-1.5 text-xs font-bold text-[#FAF5E6] transition hover:bg-[#3C2B22] disabled:opacity-50 motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2A1E17]"
            >
              {confirming ? "Placing..." : "Confirm order"}
            </button>
            <button
              type="button"
              disabled={confirming}
              onClick={onChangeSomething}
              className="rounded-full border-[1.5px] border-[#2A1E17] bg-white px-4 py-1.5 text-xs font-bold text-[#2A1E17] transition hover:bg-[#F9C623] motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2A1E17]"
            >
              Change something
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
