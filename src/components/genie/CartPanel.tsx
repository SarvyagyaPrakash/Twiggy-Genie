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
    <aside aria-label="Live cart" className="ed-card p-4">
      <div className="flex items-center justify-between border-b border-[#2A1E17]/15 pb-2.5">
        <h2 className="ed-serif text-base font-black text-[#2A1E17] italic">Your Cart</h2>
        <span className="ed-mono rounded-full border border-[#2A1E17] bg-[#F9C623] px-2 py-0.5 text-[11px] font-bold text-[#2A1E17]">
          {items.length} item(s)
        </span>
      </div>

      {!cart || items.length === 0 ? (
        <p className="mt-3 text-xs text-[#4E3B30]">
          Cart is empty. Ask Genie to search or use Quick Order.
        </p>
      ) : (
        <div className="mt-3 space-y-3">
          {cart.restaurant && (
            <p className="ed-mono text-xs font-bold text-[#B62219]">{cart.restaurant.name}</p>
          )}
          <ul className="space-y-2.5">
            {items.map((item) => (
              <li
                key={item.id}
                className="flex items-center justify-between gap-2 rounded-[10px] border border-[#2A1E17] bg-[#FAF5E6] p-2.5"
              >
                <div className="min-w-0">
                  <p className="truncate text-xs font-bold text-[#2A1E17]">{item.name}</p>
                  <p className="ed-mono text-[11px] text-[#4E3B30]">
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
                    className="h-6 w-6 rounded-full border border-[#2A1E17] bg-white text-xs font-bold text-[#2A1E17] hover:bg-[#F9C623] disabled:opacity-50"
                  >
                    -
                  </button>
                  <span className="ed-mono w-5 text-center text-xs font-bold">{item.quantity}</span>
                  <button
                    type="button"
                    disabled={busy}
                    aria-label={`Increase ${item.name} quantity`}
                    onClick={() => onChangeQty(item.id, item.quantity + 1)}
                    className="h-6 w-6 rounded-full border border-[#2A1E17] bg-white text-xs font-bold text-[#2A1E17] hover:bg-[#F9C623] disabled:opacity-50"
                  >
                    +
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    aria-label={`Remove ${item.name}`}
                    onClick={() => onRemove(item.id)}
                    className="ml-1 rounded px-1.5 py-0.5 text-[11px] font-bold text-[#B62219] hover:bg-[#DC2F24] hover:text-white disabled:opacity-50"
                  >
                    ×
                  </button>
                </div>
              </li>
            ))}
          </ul>

          <div className="border-t border-[#2A1E17]/15 pt-2.5 text-xs">
            <div className="ed-mono flex justify-between font-bold text-[#2A1E17]">
              <span>Total</span>
              <span>₹{cart.total}</span>
            </div>
            {cart.eta_minutes !== null && (
              <p className="ed-mono mt-0.5 text-[11px] text-[#4E3B30]">
                Est. ETA: {cart.eta_minutes} min
              </p>
            )}
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={onPreviewFromCart}
            className="w-full rounded-full border-[1.5px] border-[#2A1E17] bg-[#2A1E17] px-3 py-2 text-xs font-bold text-[#FAF5E6] transition hover:bg-[#3C2B22] disabled:opacity-50 motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2A1E17]"
          >
            Preview & confirm cart
          </button>
        </div>
      )}
    </aside>
  );
}
