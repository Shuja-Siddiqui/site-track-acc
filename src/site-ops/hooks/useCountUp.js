import { useEffect, useMemo, useRef, useState } from "react";

const parseCountTarget = (value) => {
  if (typeof value === "number" && Number.isFinite(value)) {
    return { kind: "number", target: value, prefix: "", suffix: "", decimals: 0 };
  }
  const text = String(value ?? "").trim();
  if (!text || text === "—" || text === "-") {
    return { kind: "static", text: text || "—" };
  }
  const match = text.match(/^([^0-9\-+]*)([-+]?\d+(?:\.\d+)?)(.*)$/);
  if (!match) return { kind: "static", text };
  const raw = match[2];
  const decimals = raw.includes(".") ? raw.split(".")[1].length : 0;
  return {
    kind: "number",
    target: Number(raw),
    prefix: match[1] || "",
    suffix: match[3] || "",
    decimals,
  };
};

const formatCounted = (parsed, current) => {
  if (parsed.decimals > 0) {
    return `${parsed.prefix}${Number(current).toFixed(parsed.decimals)}${parsed.suffix}`;
  }
  return `${parsed.prefix}${Math.round(current).toLocaleString()}${parsed.suffix}`;
};

/**
 * Counts a numeric card value from 0 → target whenever `trigger` increases.
 * Non-numeric values (e.g. stage names) render as-is.
 */
export const useCountUp = (value, { trigger = 0, duration = 750 } = {}) => {
  const parsed = useMemo(() => parseCountTarget(value), [value]);
  const frameRef = useRef(null);
  const [display, setDisplay] = useState(() =>
    parsed.kind === "number" ? formatCounted(parsed, 0) : parsed.text,
  );

  useEffect(() => {
    if (parsed.kind !== "number") {
      setDisplay(parsed.text);
      return undefined;
    }

    if (trigger <= 0) {
      setDisplay(formatCounted(parsed, parsed.target));
      return undefined;
    }

    if (frameRef.current != null) {
      cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
    }

    const target = parsed.target;
    setDisplay(formatCounted(parsed, 0));
    const start = performance.now();
    const tick = (now) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - (1 - t) ** 3;
      setDisplay(formatCounted(parsed, target * eased));
      if (t < 1) {
        frameRef.current = requestAnimationFrame(tick);
      } else {
        setDisplay(formatCounted(parsed, target));
        frameRef.current = null;
      }
    };
    frameRef.current = requestAnimationFrame(tick);

    return () => {
      if (frameRef.current != null) cancelAnimationFrame(frameRef.current);
    };
  }, [trigger, parsed, duration]);

  return {
    display,
    canCount: parsed.kind === "number",
  };
};
