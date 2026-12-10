import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

/**
 * Shared table pagination — Previous / page numbers / Next
 * Active page uses --theme-color.
 */
export function TablePagination({
  page = 1,
  totalPages = 1,
  onPageChange,
  fromRow,
  toRow,
  total,
  label = "entries",
  pageSize,
  onPageSizeChange,
  pageSizeOptions = [10, 25, 50, 100, 150],
  maxButtons = 5,
  className = "",
  showSummary = true,
}) {
  const [compact, setCompact] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    const mq = window.matchMedia("(max-width: 639px)");
    const update = () => setCompact(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  const safeTotalPages = Math.max(1, Number(totalPages) || 1);
  const currentPage = Math.min(Math.max(1, Number(page) || 1), safeTotalPages);
  const canGoPrev = currentPage > 1;
  const canGoNext = currentPage < safeTotalPages;
  const buttonCount = Math.min(compact ? 3 : maxButtons, safeTotalPages);

  const pageNumbers = useMemo(() => {
    const start = Math.max(
      1,
      Math.min(
        currentPage - Math.floor(buttonCount / 2),
        safeTotalPages - buttonCount + 1,
      ),
    );
    return Array.from({ length: buttonCount }, (_, i) => start + i);
  }, [currentPage, safeTotalPages, buttonCount]);

  const changePage = (next) => {
    if (typeof onPageChange !== "function") return;
    const clamped = Math.min(Math.max(1, next), safeTotalPages);
    if (clamped !== currentPage) onPageChange(clamped);
  };

  const navClass =
    "inline-flex h-8 shrink-0 items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white text-[13px] font-medium text-[#131b2e] transition hover:border-[var(--theme-color)]/40 hover:bg-[var(--theme-color)]/5 disabled:cursor-not-allowed disabled:border-slate-100 disabled:bg-white disabled:text-[#9aa0b4] disabled:hover:bg-white";

  return (
    <div
      className={`flex flex-col gap-2.5 bg-[#f2f3ff] px-3 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:px-5 sm:py-3.5 ${className}`}
    >
      {showSummary ? (
        <p className="w-full text-center text-[11px] leading-snug text-[#464554] sm:w-auto sm:flex-1 sm:text-left sm:text-xs">
          {fromRow != null && toRow != null && total != null ? (
            <>
              Showing{" "}
              <span className="font-semibold text-[#131b2e]">{fromRow}</span> to{" "}
              <span className="font-semibold text-[#131b2e]">{toRow}</span> of{" "}
              <span className="font-semibold text-[#131b2e]">{total}</span>{" "}
              {label}
            </>
          ) : null}
          {typeof onPageSizeChange === "function" ? (
            <span className="ml-3 hidden items-center gap-1.5 align-middle sm:inline-flex">
              <span>Rows per page:</span>
              <select
                value={pageSize}
                onChange={(e) => onPageSizeChange(Number(e.target.value))}
                className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-[#131b2e] focus:outline-none focus:ring-2 focus:ring-[var(--theme-color)]/30"
              >
                {pageSizeOptions.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </span>
          ) : null}
        </p>
      ) : null}

      <div className="flex w-full shrink-0 items-center justify-center gap-1.5 sm:w-auto sm:justify-end">
        <button
          type="button"
          onClick={() => changePage(currentPage - 1)}
          disabled={!canGoPrev}
          aria-label="Previous page"
          className={`${navClass} ${compact ? "w-8 px-0" : "px-3"}`}
        >
          <ChevronLeft className="h-4 w-4" />
          {!compact && <span>Previous</span>}
        </button>

        {pageNumbers.map((num) => {
          const active = num === currentPage;
          return (
            <button
              key={num}
              type="button"
              onClick={() => changePage(num)}
              aria-label={`Page ${num}`}
              aria-current={active ? "page" : undefined}
              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-xs font-semibold transition ${
                active
                  ? "bg-[var(--theme-color)] text-white shadow-sm"
                  : "border border-slate-200 bg-white text-[#131b2e] hover:border-[var(--theme-color)]/40 hover:bg-[var(--theme-color)]/5"
              }`}
            >
              {num}
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => changePage(currentPage + 1)}
          disabled={!canGoNext}
          aria-label="Next page"
          className={`${navClass} ${compact ? "w-8 px-0" : "px-3"}`}
        >
          {!compact && <span>Next</span>}
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
