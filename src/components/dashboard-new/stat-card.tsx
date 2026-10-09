import { cn } from "@/lib/utils";
import { LucideIcon } from "lucide-react";

interface StatCardProps {
  title: string;
  value: string;
  /** Optional right-side amount (e.g. freight) shown after a vertical divider */
  secondaryValue?: string;
  secondaryLabel?: string;
  change?: string;
  changeType?: "positive" | "negative";
  bgColor: string;
  textColor?: string;
  icon?: LucideIcon;
}

export function StatCard({
  title,
  value,
  secondaryValue,
  secondaryLabel,
  change,
  bgColor,
  textColor = "text-black",
  icon: Icon,
}: StatCardProps) {
  const showSplit = Boolean(secondaryValue);

  return (
    <div
      className={cn(
        "relative rounded-lg p-4 sm:p-5 bg-white w-full border border-black/20",
        // bgColor
      )}
    >
      <div className="relative z-10">
        <div className="text-base sm:text-lg font-medium mb-3 flex items-center justify-between opacity-90">
          <span>{title}</span>
          {Icon && <Icon className="w-5 h-5 shrink-0" />}
        </div>

        {showSplit ? (
          <div className="grid grid-cols-[1fr_auto_1fr] gap-x-3 items-start mb-3">
            <div className="min-w-0">
              {change && (
                <p className="text-[11px] uppercase tracking-wide text-muted-foreground mb-1">
                  {change}
                </p>
              )}
              <div
                className={cn(
                  "text-lg sm:text-xl font-bold tracking-tight tabular-nums leading-snug break-words",
                  textColor
                )}
              >
                {value}
              </div>
            </div>
            <div className="w-px self-stretch bg-black/20 min-h-[2.5rem]" aria-hidden />
            <div className="min-w-0">
              {secondaryLabel && (
                <p className="text-[11px] uppercase tracking-wide text-muted-foreground mb-1">
                  {secondaryLabel}
                </p>
              )}
              <div
                className={cn(
                  "text-lg sm:text-xl font-bold tracking-tight tabular-nums leading-snug break-words",
                  textColor
                )}
              >
                {secondaryValue}
              </div>
            </div>
          </div>
        ) : (
          <div className="mb-3">
            <div className={cn("text-2xl sm:text-3xl font-bold tracking-tight tabular-nums", textColor)}>
              {value}
            </div>
          </div>
        )}

        <div className="w-1/2 h-[2px] bg-black/50 rounded-full opacity-60" />
      </div>
    </div>
  );
}
