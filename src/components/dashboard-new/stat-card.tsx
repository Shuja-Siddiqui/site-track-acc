import { cn } from "@/lib/utils";
import { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";

interface StatCardProps {
  title: string;
  value: string;
  /** Optional right-side amount (e.g. freight) shown after a vertical divider */
  secondaryValue?: ReactNode;
  secondaryLabel?: string;
  change?: string;
  changeType?: "positive" | "negative";
  bgColor: string;
  textColor?: string;
  icon?: LucideIcon;
  /** Hover hint on the card title */
  titleTooltip?: string;
  /**
   * Extra metrics in equal columns (e.g. Freight: Net | Paid | Recovered).
   * When set, replaces the default value / split layout.
   */
  metrics?: Array<{ label: string; value: string; tooltip?: string }>;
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
  titleTooltip,
  metrics,
}: StatCardProps) {
  const showMetrics = Boolean(metrics && metrics.length > 0);
  const showSplit = !showMetrics && Boolean(secondaryValue);

  const titleEl = titleTooltip ? (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className="cursor-help border-b border-dotted border-black/30">
          {title}
        </span>
      </TooltipTrigger>
      <TooltipContent side="top" className="max-w-[260px] text-xs leading-snug">
        {titleTooltip}
      </TooltipContent>
    </Tooltip>
  ) : (
    <span>{title}</span>
  );

  return (
    <TooltipProvider delayDuration={200}>
    <div
      className={cn(
        "relative rounded-lg p-4 sm:p-5 bg-white w-full border border-black/20",
        // bgColor
      )}
    >
      <div className="relative z-10">
        <div className="text-base sm:text-lg font-medium mb-3 flex items-center justify-between opacity-90">
          {titleEl}
          {Icon && <Icon className="w-5 h-5 shrink-0" />}
        </div>

        {showMetrics ? (
          <div
            className={cn(
              "grid gap-x-2 mb-3",
              metrics!.length === 3 ? "grid-cols-3" : "grid-cols-2"
            )}
          >
            {metrics!.map((m, i) => (
              <div
                key={m.label}
                className={cn(
                  "min-w-0",
                  i > 0 && "border-l border-black/15 pl-2"
                )}
              >
                {m.tooltip ? (
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <p className="text-[10px] sm:text-[11px] uppercase tracking-wide text-muted-foreground mb-1 truncate cursor-help border-b border-dotted border-muted-foreground/40 w-fit">
                        {m.label}
                      </p>
                    </TooltipTrigger>
                    <TooltipContent
                      side="top"
                      className="max-w-[240px] text-xs leading-snug"
                    >
                      {m.tooltip}
                    </TooltipContent>
                  </Tooltip>
                ) : (
                  <p className="text-[10px] sm:text-[11px] uppercase tracking-wide text-muted-foreground mb-1 truncate">
                    {m.label}
                  </p>
                )}
                <div
                  className={cn(
                    "text-sm sm:text-base font-bold tracking-tight tabular-nums leading-snug",
                    textColor
                  )}
                >
                  {m.value}
                </div>
              </div>
            ))}
          </div>
        ) : showSplit ? (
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
    </TooltipProvider>
  );
}
