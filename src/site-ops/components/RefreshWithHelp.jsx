import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CircleHelp, RefreshCw } from "lucide-react";

/**
 * Refresh button + "?" tip (hover/focus only).
 * Tooltip portals to document.body so it never sits behind charts/cards.
 */
export const RefreshWithHelp = ({
  onRefresh,
  isRefreshing = false,
  helpTitle = "Auto refresh",
  helpMessage = "The data updates automatically every 2 minutes. You can also click Refresh anytime to get the latest updates.",
  className = "",
  buttonClassName = "",
}) => {
  const [isHelpOpen, setIsHelpOpen] = useState(false);
  const [showHelpPulse, setShowHelpPulse] = useState(true);
  const [tooltipStyle, setTooltipStyle] = useState({ top: 0, left: 0 });
  const helpRef = useRef(null);
  const tipRef = useRef(null);

  useEffect(() => {
    const pulseTimer = window.setTimeout(() => setShowHelpPulse(false), 4000);
    return () => window.clearTimeout(pulseTimer);
  }, []);

  const updateTooltipPosition = () => {
    const anchor = helpRef.current;
    if (!anchor) return;
    const rect = anchor.getBoundingClientRect();
    const tipWidth = tipRef.current?.offsetWidth || 256;
    const tipHeight = tipRef.current?.offsetHeight || 96;
    const gap = 8;
    const padding = 12;

    let left = rect.right - tipWidth;
    left = Math.max(
      padding,
      Math.min(left, window.innerWidth - tipWidth - padding),
    );

    let top = rect.bottom + gap;
    if (top + tipHeight > window.innerHeight - padding) {
      top = Math.max(padding, rect.top - tipHeight - gap);
    }

    setTooltipStyle({ top, left });
  };

  useLayoutEffect(() => {
    if (!isHelpOpen) return undefined;
    updateTooltipPosition();
    const onReposition = () => updateTooltipPosition();
    window.addEventListener("resize", onReposition);
    window.addEventListener("scroll", onReposition, true);
    return () => {
      window.removeEventListener("resize", onReposition);
      window.removeEventListener("scroll", onReposition, true);
    };
  }, [isHelpOpen]);

  useEffect(() => {
    if (!isHelpOpen) return undefined;
    const handleEscape = (event) => {
      if (event.key === "Escape") setIsHelpOpen(false);
    };
    document.addEventListener("keydown", handleEscape);
    return () => document.removeEventListener("keydown", handleEscape);
  }, [isHelpOpen]);

  const openHelp = () => {
    setIsHelpOpen(true);
    setShowHelpPulse(false);
  };

  const tooltip =
    isHelpOpen && typeof document !== "undefined"
      ? createPortal(
          <div
            ref={tipRef}
            role="tooltip"
            style={{
              position: "fixed",
              top: tooltipStyle.top,
              left: tooltipStyle.left,
              zIndex: 9999,
            }}
            className="pointer-events-none w-[min(16rem,calc(100vw-1.5rem))] rounded-lg bg-gray-900 px-3 py-2.5 text-xs leading-relaxed text-white shadow-xl"
          >
            <p className="mb-1 font-semibold">{helpTitle}</p>
            <p>{helpMessage}</p>
            <span className="absolute -top-1.5 right-3 h-3 w-3 rotate-45 bg-gray-900" />
          </div>,
          document.body,
        )
      : null;

  return (
    <div className={`relative flex items-center gap-1.5 ${className}`}>
      <button
        type="button"
        onClick={onRefresh}
        disabled={isRefreshing}
        aria-label="Refresh"
        aria-busy={isRefreshing}
        className={
          buttonClassName ||
          "inline-flex items-center gap-1.5 rounded-lg border border-[var(--theme-color)] bg-white px-2.5 py-1.5 text-xs font-medium text-[var(--theme-color)] transition-colors hover:bg-[var(--theme-color)] hover:text-white disabled:cursor-wait disabled:opacity-80"
        }
      >
        <RefreshCw
          size={14}
          className={`shrink-0 ${isRefreshing ? "animate-spin" : ""}`}
        />
        <span className="hidden sm:inline">Refresh</span>
      </button>

      <div
        ref={helpRef}
        className="relative flex items-center"
        onMouseEnter={openHelp}
        onMouseLeave={() => setIsHelpOpen(false)}
      >
        <button
          type="button"
          onFocus={openHelp}
          onBlur={() => setIsHelpOpen(false)}
          aria-label="How refresh works"
          aria-expanded={isHelpOpen}
          className={`relative inline-flex h-7 w-7 items-center justify-center rounded-full border border-[var(--theme-color)] text-[var(--theme-color)] transition-all hover:bg-[var(--theme-color)] hover:text-white focus:outline-none focus:ring-2 focus:ring-[var(--theme-color)]/40 ${
            showHelpPulse ? "animate-pulse" : ""
          } ${isHelpOpen ? "bg-[var(--theme-color)] text-white" : "bg-white"}`}
        >
          <CircleHelp size={14} />
          {showHelpPulse && (
            <span className="absolute inset-0 rounded-full border-2 border-[var(--theme-color)] animate-ping opacity-40" />
          )}
        </button>
      </div>
      {tooltip}
    </div>
  );
};
