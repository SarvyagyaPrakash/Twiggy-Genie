"use client";

export interface CartViewData {
  restaurant: { name: string; city: string; is_open: boolean } | null;
  items: Array<{
    id: string;
    dish_id: string;
    name: string;
    quantity: number;
    price: number;
    line_total: number;
    safe: boolean;
  }>;
  total: number;
  eta_minutes: number | null;
}

export function CartPanel({
  cart,
  busy,
  onChangeQty,
  onRemove,
  onPreviewFromCart,
}: {
  cart: CartViewData | null;
  busy: boolean;
  onChangeQty: (itemId: string, nextQty: number) => void;
  onRemove: (itemId: string) => void;
  onPreviewFromCart: () => void;
}) {
  const items = cart?.items ?? [];

  return (
    <aside
      aria-label="Live cart"
      className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs"
    >
      <div className="flex items-center justify-between border-b border-slate-100 pb-2">
        <h2 className="text-sm font-semibold text-slate-900">Your Cart</h2>
        <span className="text-xs font-medium text-slate-500">{items.length} item(s)</span>
      </div>

      {!cart || items.length === 0 ? (
        <p className="mt-3 text-xs text-slate-500">
          Cart is empty. Ask Genie to search or use Quick Order.
        </p>
      ) : (
        <div className="mt-3 space-y-3">
          {cart.restaurant && (
            <p className="text-xs font-medium text-teal-800">{cart.restaurant.name}</p>
          )}
          <ul className="space-y-2.5">
            {items.map((item) => (
              <li
                key={item.id}
                className="flex items-center justify-between gap-2 rounded-lg border border-slate-100 bg-slate-50 p-2"
              >
                <div className="min-w-0">
                  <p className="truncate text-xs font-medium text-slate-900">{item.name}</p>
                  <p className="text-[11px] text-slate-600">
                    ₹{item.line_total} · {item.safe ? "Safe" : "Check profile"}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    disabled={busy}
                    aria-label={`Decrease ${item.name} quantity`}
                    onClick={() =>
                      item.quantity > 1
                        ? onChangeQty(item.id, item.quantity - 1)
                        : onRemove(item.id)
                    }
                    className="h-6 w-6 rounded border border-slate-300 bg-white text-xs font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                  >
                    -
                  </button>
                  <span className="w-5 text-center text-xs font-semibold">{item.quantity}</span>
                  <button
                    type="button"
                    disabled={busy}
                    aria-label={`Increase ${item.name} quantity`}
                    onClick={() => onChangeQty(item.id, item.quantity + 1)}
                    className="h-6 w-6 rounded border border-slate-300 bg-white text-xs font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                  >
                    +
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    aria-label={`Remove ${item.name}`}
                    onClick={() => onRemove(item.id)}
                    className="ml-1 rounded px-1.5 py-0.5 text-[11px] text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                  >
                    ×
                  </button>
                </div>
              </li>
            ))}
          </ul>

          <div className="border-t border-slate-100 pt-2.5 text-xs">
            <div className="flex justify-between font-semibold text-slate-900">
              <span>Total</span>
              <span>₹{cart.total}</span>
            </div>
            {cart.eta_minutes !== null && (
              <p className="mt-0.5 text-[11px] text-slate-500">Est. ETA: {cart.eta_minutes} min</p>
            )}
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={onPreviewFromCart}
            className="w-full rounded-lg bg-teal-700 px-3 py-2 text-xs font-semibold text-white transition hover:bg-teal-800 disabled:opacity-50 motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
          >
            Preview & confirm cart
          </button>
        </div>
      )}
    </aside>
  );
}
