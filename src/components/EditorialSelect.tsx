"use client";

import { useEffect, useId, useRef, useState } from "react";

export interface EditorialSelectOption {
  value: string;
  label: string;
}

export function EditorialSelect({
  id,
  ariaLabel,
  value,
  onChange,
  options,
  capitalize = false,
  compact = false,
}: {
  id?: string;
  ariaLabel?: string;
  value: string;
  onChange: (nextValue: string) => void;
  options: EditorialSelectOption[];
  capitalize?: boolean;
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [highlightedIdx, setHighlightedIdx] = useState<number>(-1);
  const rootRef = useRef<HTMLDivElement>(null);
  const listId = useId();

  const selected = options.find((opt) => opt.value === value) ?? options[0];

  useEffect(() => {
    if (!open) return;
    function handleOutside(ev: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(ev.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [open]);

  function openMenu() {
    const idx = Math.max(
      0,
      options.findIndex((o) => o.value === value)
    );
    setHighlightedIdx(idx);
    setOpen(true);
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLButtonElement>) {
    if (!open) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp" || e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        openMenu();
      }
      return;
    }

    if (e.key === "Escape" || e.key === "Tab") {
      setOpen(false);
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setHighlightedIdx((prev) => (prev + 1) % Math.max(1, options.length));
      return;
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlightedIdx(
        (prev) => (prev - 1 + Math.max(1, options.length)) % Math.max(1, options.length)
      );
      return;
    }
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      const picked = options[highlightedIdx];
      if (picked) {
        onChange(picked.value);
      }
      setOpen(false);
    }
  }

  return (
    <div ref={rootRef} className="relative w-full">
      <button
        id={id}
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        onClick={() => (open ? setOpen(false) : openMenu())}
        onKeyDown={handleKeyDown}
        className={`flex w-full items-center justify-between gap-2 border-[1.5px] border-[#2A1E17] bg-[#FAF5E6] text-left font-medium text-[#2A1E17] transition hover:bg-white focus:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2A1E17] ${
          compact
            ? "rounded-[10px] px-2.5 py-1.5 text-xs"
            : "mt-1.5 rounded-[12px] px-3.5 py-2.5 text-sm"
        } ${capitalize ? "capitalize" : ""}`}
      >
        <span className="truncate">{selected?.label ?? ""}</span>
        <svg
          aria-hidden="true"
          viewBox="0 0 20 20"
          className={`h-4 w-4 shrink-0 text-[#2A1E17] transition-transform duration-150 ${
            open ? "rotate-180" : ""
          }`}
          fill="none"
        >
          <path
            d="m5 7.5 5 5 5-5"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>

      {open && (
        <ul
          id={listId}
          role="listbox"
          className="absolute right-0 left-0 z-50 mt-1.5 max-h-60 overflow-y-auto rounded-[14px] border-[1.5px] border-[#2A1E17] bg-[#FAF5E6] p-1.5 shadow-[4px_4px_0_#2A1E17]"
        >
          {options.map((opt, idx) => {
            const isSelected = opt.value === value;
            const isHighlighted = idx === highlightedIdx;
            return (
              <li
                key={opt.value}
                role="option"
                aria-selected={isSelected}
                onMouseEnter={() => setHighlightedIdx(idx)}
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
                }}
                className={`flex cursor-pointer items-center justify-between gap-2 rounded-[9px] px-3 py-2 text-left transition ${
                  compact ? "text-xs" : "text-sm"
                } ${capitalize ? "capitalize" : ""} ${
                  isSelected
                    ? "border border-[#2A1E17] bg-[#F9C623] font-bold text-[#2A1E17]"
                    : isHighlighted
                      ? "bg-[#F9C623]/65 font-semibold text-[#2A1E17]"
                      : "font-medium text-[#2A1E17] hover:bg-[#F9C623]/65"
                }`}
              >
                <span className="truncate">{opt.label}</span>
                {isSelected && (
                  <span
                    aria-hidden="true"
                    className="ed-mono shrink-0 rounded-full border border-[#2A1E17] bg-[#3FA688] px-1.5 py-0.2 text-[10px] font-bold text-[#10261F]"
                  >
                    ✓
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
