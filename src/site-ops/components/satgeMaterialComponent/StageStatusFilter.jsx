import { Filter } from "lucide-react";
import { STAGE_STATUS_FILTER_OPTIONS } from "./stageMaterialUtils";

export function StageStatusFilter({ value, onChange, className = "" }) {
  return (
    <div
      className={`flex flex-wrap items-center gap-3 ${className}`}
    >
      <div className="flex items-center gap-1.5 shrink-0">
        <Filter className="h-3.5 w-3.5 text-slate-500" aria-hidden />
        <span className="text-xs font-medium text-slate-600 sm:text-sm">
          Filter by status
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {STAGE_STATUS_FILTER_OPTIONS.map((option) => {
          const isActive = value === option.value;
          return (
            <button
              key={option.value}
              type="button"
              onClick={() => onChange(option.value)}
              aria-pressed={isActive}
              className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition sm:text-xs ${
                isActive
                  ? "sidebar-tab-active bg-[var(--theme-color)] text-white"
                  : "bg-gray-100 text-gray-600 hover:bg-gray-200"
              }`}
            >
              {option.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
