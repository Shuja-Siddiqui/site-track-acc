import { Clock } from "lucide-react";
import {
  getStageStatusBadgeClassName,
  isStageDelayed,
  resolveStageStatus,
} from "./stageMaterialUtils";

export function StageStatusBadge({ section, className = "" }) {
  const status = resolveStageStatus(section);
  const delayed = isStageDelayed(section);

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 sm:px-4 sm:py-1.5 text-[11px] sm:text-sm font-semibold ${getStageStatusBadgeClassName(status)} ${delayed ? "ring-1 ring-red-300" : ""} ${className}`}
      title={delayed ? "Delayed — past end date" : status}
    >
      <span>{status}</span>
      {delayed && (
        <Clock
          className="h-3.5 w-3.5 shrink-0 text-red-600"
          aria-label="Delayed"
        />
      )}
    </span>
  );
}
