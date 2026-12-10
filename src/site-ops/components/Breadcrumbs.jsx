import { Link } from "react-router-dom";
import { ChevronRight } from "lucide-react";

/**
 * Shared breadcrumbs.
 * @param {{ label: string, to?: string }[]} items
 * Last item is the current page (highlighted, not linked).
 */
export function Breadcrumbs({ items = [], className = "" }) {
  const crumbs = (Array.isArray(items) ? items : []).filter(
    (item) => item && String(item.label || "").trim(),
  );
  if (!crumbs.length) return null;

  return (
    <nav
      aria-label="Breadcrumb"
      className={`mb-0 hidden flex-wrap items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400 sm:flex sm:text-xs ${className}`}
    >
      {crumbs.map((item, index) => {
        const isLast = index === crumbs.length - 1;
        const label = String(item.label).trim();
        return (
          <span key={`${label}-${index}`} className="inline-flex items-center gap-1.5">
            {index > 0 ? (
              <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-300" aria-hidden />
            ) : null}
            {item.to && !isLast ? (
              <Link
                to={item.to}
                className="transition-colors hover:text-[var(--theme-color)]"
              >
                {label}
              </Link>
            ) : (
              <span
                className={isLast ? "text-[var(--theme-color)]" : undefined}
                aria-current={isLast ? "page" : undefined}
              >
                {label}
              </span>
            )}
          </span>
        );
      })}
    </nav>
  );
}

export default Breadcrumbs;
