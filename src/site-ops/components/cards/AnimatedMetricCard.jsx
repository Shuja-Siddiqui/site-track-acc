import { useEffect, useState } from "react";
import { useCountUp } from "../../hooks/useCountUp";

const MARKS = ["spark", "stream", "progress", "health"];

/**
 * Shared KPI card with enter lift, icon motion, and 0→value count on load.
 */
export function AnimatedMetricCard({
  title,
  value,
  icon: Icon = null,
  iconWrapClass = "bg-[var(--theme-color)]/10 text-[var(--theme-color)]",
  mark = "spark",
  animDelay = "",
  isLoading = false,
  meta = null,
  footer = null,
  leadingDotClass = "",
  bottomBarClass = "",
  className = "",
  valueClassName = "text-2xl sm:text-3xl font-bold tracking-tight text-slate-900",
  titleClassName = "text-[9px] sm:text-[11px] font-bold uppercase tracking-wider text-slate-400 line-clamp-2",
}) {
  const markClass = MARKS.includes(mark) ? `card-mark-${mark}` : "card-mark-spark";
  const [playEnter, setPlayEnter] = useState(false);
  const [countToken, setCountToken] = useState(0);

  useEffect(() => {
    if (isLoading) {
      setPlayEnter(false);
      return undefined;
    }
    setPlayEnter(true);
    setCountToken((n) => n + 1);
    const timer = window.setTimeout(() => setPlayEnter(false), 900);
    return () => window.clearTimeout(timer);
  }, [isLoading]);

  const { display, canCount } = useCountUp(value, {
    trigger: isLoading ? 0 : countToken,
    duration: 750,
  });

  if (isLoading) {
    return (
      <div
        className={`anim-card relative min-h-[110px] animate-pulse overflow-hidden rounded-xl border border-slate-200 bg-white p-3 shadow-sm sm:min-h-[120px] sm:p-4 ${animDelay} ${className}`}
      >
        <div className="mb-3 flex items-center justify-between">
          <div className="h-2.5 w-16 rounded bg-slate-200 sm:w-24" />
          <div className="h-7 w-7 rounded-lg bg-slate-100 sm:h-8 sm:w-8" />
        </div>
        <div className="mb-2 h-7 w-10 rounded bg-slate-200" />
        <div className="h-3 w-24 rounded bg-slate-100 sm:w-32" />
      </div>
    );
  }

  return (
    <div
      className={`anim-card ${markClass} group relative flex min-h-[110px] flex-col justify-between overflow-hidden rounded-xl border border-slate-200 bg-white p-3 shadow-sm sm:min-h-[120px] sm:p-4 ${animDelay} ${
        playEnter ? "anim-card-enter" : ""
      } ${className}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-start justify-between gap-2">
            <span className={titleClassName}>{title}</span>
            {leadingDotClass ? (
              <span
                className={`mt-1 h-2 w-2 shrink-0 rounded-full ${leadingDotClass}`}
              />
            ) : null}
          </div>
          <div className="mt-1 flex flex-wrap items-baseline gap-1.5 sm:gap-2">
            <span className={`${valueClassName} tabular-nums`}>
              {canCount ? display : value ?? 0}
            </span>
            {meta}
          </div>
        </div>
        {Icon ? (
          <div
            className={`anim-icon flex h-8 w-8 shrink-0 items-center justify-center rounded-lg sm:h-10 sm:w-10 ${iconWrapClass} ${
              playEnter ? "anim-icon-enter" : ""
            }`}
          >
            <Icon className="h-4 w-4 sm:h-[22px] sm:w-[22px]" />
          </div>
        ) : null}
      </div>
      {footer ? <div className="mt-2">{footer}</div> : null}
      {bottomBarClass ? (
        <div
          className={`absolute bottom-0 left-0 right-0 h-0.5 ${bottomBarClass}`}
        />
      ) : null}
    </div>
  );
}

/** Drop-in count-up number for custom card layouts */
export function CountUpValue({
  value,
  isLoading = false,
  className = "",
  triggerExtra = 0,
}) {
  const [countToken, setCountToken] = useState(0);

  useEffect(() => {
    if (isLoading) return;
    setCountToken((n) => n + 1);
  }, [isLoading, value]);

  const { display, canCount } = useCountUp(value, {
    trigger: isLoading ? 0 : countToken + triggerExtra,
    duration: 750,
  });

  return (
    <span className={`tabular-nums ${className}`}>
      {canCount ? display : value ?? 0}
    </span>
  );
}
