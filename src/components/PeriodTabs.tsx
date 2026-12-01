"use client";

import { cn } from "@/lib/utils";

/** Compact segmented control for chart periods. */
export function PeriodTabs<T extends string>({
  periods,
  value,
  onChange,
  className,
}: {
  periods: readonly T[];
  value: T;
  onChange: (period: T) => void;
  className?: string;
}) {
  return (
    <div className={cn("inline-flex gap-0.5 rounded-lg border border-white/[0.08] bg-white/[0.02] p-0.5", className)} role="tablist" aria-label="Chart period">
      {periods.map((p) => (
        <button
          key={p}
          type="button"
          role="tab"
          aria-selected={value === p}
          onClick={() => onChange(p)}
          className={cn(
            "rounded-md px-2 py-1 font-mono text-[11px] font-medium transition-colors",
            value === p ? "bg-white text-black" : "text-zinc-400 hover:text-white",
          )}
        >
          {p}
        </button>
      ))}
    </div>
  );
}
