"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

export const PAGE_SIZE_OPTIONS = [10, 25, 50] as const;

/**
 * Client-side pagination state. The current page is clamped on read, so shrinking the
 * list (filters, search, refresh) never leaves the table on an empty page.
 */
export function usePagination<T>(items: T[], initialPageSize = 25) {
  const [rawPage, setPage] = useState(1);
  const [pageSize, setPageSizeState] = useState(initialPageSize);

  const total = items.length;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(Math.max(1, rawPage), pageCount);
  const start = (page - 1) * pageSize;
  const pageItems = items.slice(start, start + pageSize);

  const setPageSize = (size: number) => {
    setPageSizeState(size);
    setPage(1);
  };

  return { page, pageSize, pageCount, total, start, pageItems, setPage, setPageSize };
}

/** Page numbers with ellipses: 1 … 4 5 6 … 12 */
function pageWindow(page: number, pageCount: number): Array<number | "gap"> {
  if (pageCount <= 7) return Array.from({ length: pageCount }, (_, i) => i + 1);
  const pages = new Set([1, pageCount, page - 1, page, page + 1]);
  if (page <= 3) [2, 3, 4].forEach((p) => pages.add(p));
  if (page >= pageCount - 2) [pageCount - 3, pageCount - 2, pageCount - 1].forEach((p) => pages.add(p));
  const sorted = Array.from(pages).filter((p) => p >= 1 && p <= pageCount).sort((a, b) => a - b);
  const out: Array<number | "gap"> = [];
  sorted.forEach((p, i) => {
    const prev = sorted[i - 1];
    if (i > 0 && p - prev === 2) out.push(prev + 1); // a one-page gap shows the page, not "…"
    else if (i > 0 && p - prev > 2) out.push("gap");
    out.push(p);
  });
  return out;
}

export function Pagination({
  page,
  pageCount,
  pageSize,
  total,
  start,
  onPageChange,
  onPageSizeChange,
  itemLabel = "rows",
  className,
}: {
  page: number;
  pageCount: number;
  pageSize: number;
  total: number;
  start: number;
  onPageChange: (page: number) => void;
  onPageSizeChange?: (size: number) => void;
  itemLabel?: string;
  className?: string;
}) {
  if (total === 0) return null;
  const end = Math.min(start + pageSize, total);

  return (
    <nav
      aria-label="Pagination"
      className={cn("flex flex-col gap-3 border-t border-white/[0.08] px-4 py-3 text-xs text-zinc-500 sm:flex-row sm:items-center sm:justify-between", className)}
    >
      <div className="flex items-center gap-4">
        <span>
          Showing <span className="font-mono text-zinc-300">{start + 1}–{end}</span> of <span className="font-mono text-zinc-300">{total}</span> {itemLabel}
        </span>
        {onPageSizeChange && (
          <label className="hidden items-center gap-2 sm:flex">
            Rows
            <select
              value={pageSize}
              onChange={(e) => onPageSizeChange(Number(e.target.value))}
              className="rounded-md border border-white/[0.08] bg-[#111114] px-2 py-1 font-mono text-zinc-200 outline-none focus:border-violet-500/40"
              aria-label="Rows per page"
            >
              {PAGE_SIZE_OPTIONS.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      {pageCount > 1 && (
        <div className="flex items-center gap-1">
          <button
            type="button"
            className="btn-ghost !px-2 !py-1"
            onClick={() => onPageChange(page - 1)}
            disabled={page <= 1}
            aria-label="Previous page"
          >
            <ChevronLeft className="size-4" />
          </button>

          <span className="px-2 font-mono text-zinc-300 sm:hidden">
            {page} / {pageCount}
          </span>

          <div className="hidden items-center gap-1 sm:flex">
            {pageWindow(page, pageCount).map((p, i) =>
              p === "gap" ? (
                <span key={`gap-${i}`} className="px-1.5 text-zinc-600">
                  …
                </span>
              ) : (
                <button
                  key={p}
                  type="button"
                  onClick={() => onPageChange(p)}
                  aria-current={p === page ? "page" : undefined}
                  className={cn(
                    "min-w-[30px] rounded-md px-2 py-1 font-mono text-xs transition-colors",
                    p === page ? "bg-white text-black" : "text-zinc-400 hover:bg-white/[0.05] hover:text-white",
                  )}
                >
                  {p}
                </button>
              ),
            )}
          </div>

          <button
            type="button"
            className="btn-ghost !px-2 !py-1"
            onClick={() => onPageChange(page + 1)}
            disabled={page >= pageCount}
            aria-label="Next page"
          >
            <ChevronRight className="size-4" />
          </button>
        </div>
      )}
    </nav>
  );
}
