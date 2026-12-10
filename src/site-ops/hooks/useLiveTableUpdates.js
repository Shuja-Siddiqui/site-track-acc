import { useEffect, useRef } from "react";
import {
  getSocket,
  joinSocketRooms,
  matchesDbChange,
  onDbChange,
} from "../lib/socketClient";

/** Default page auto-refresh interval after first load (2 minutes). */
export const PAGE_POLL_MS = 2 * 60 * 1000;

/**
 * Socket.IO live updates + polling fallback.
 * @param {object} params
 * @param {(opts?: { silent?: boolean }) => void} params.refresh
 * @param {string[]} [params.tables] Table names (Prisma model names).
 * @param {{ table: string, schema?: string, filter?: string }[]} [params.postgresWatch]
 * @param {string} [params.channelKey]
 * @param {boolean} [params.enabled]
 * @param {number} [params.activeIntervalMs]
 * @param {number} [params.backgroundIntervalMs]
 * @param {number} [params.debounceMs]
 * @param {unknown[]} [params.dependencies]
 * @param {{ current: null | (() => void) }} [params.resetPollingRef]
 */
export const useLiveTableUpdates = ({
  refresh,
  tables = [],
  postgresWatch,
  channelKey = "page",
  enabled = true,
  activeIntervalMs = PAGE_POLL_MS,
  backgroundIntervalMs = PAGE_POLL_MS,
  debounceMs = 350,
  dependencies = [],
  resetPollingRef,
}) => {
  const refreshRef = useRef(refresh);
  const debounceTimeoutRef = useRef(null);
  const pollingIntervalRef = useRef(null);
  const schedulePollingRef = useRef(() => {});

  useEffect(() => {
    refreshRef.current = refresh;
  }, [refresh]);

  useEffect(() => {
    if (!enabled || typeof refreshRef.current !== "function") {
      if (resetPollingRef) resetPollingRef.current = null;
      return undefined;
    }

    const schedulePolling = () => {
      if (pollingIntervalRef.current) {
        clearInterval(pollingIntervalRef.current);
      }
      const interval = document.hidden ? backgroundIntervalMs : activeIntervalMs;
      pollingIntervalRef.current = setInterval(() => {
        refreshRef.current({ silent: true });
      }, interval);
    };
    schedulePollingRef.current = schedulePolling;

    if (resetPollingRef) {
      resetPollingRef.current = () => {
        schedulePollingRef.current();
      };
    }

    const triggerRefresh = () => {
      if (debounceTimeoutRef.current) {
        clearTimeout(debounceTimeoutRef.current);
      }
      debounceTimeoutRef.current = setTimeout(() => {
        refreshRef.current({ silent: true });
        schedulePollingRef.current();
      }, debounceMs);
    };

    schedulePolling();
    document.addEventListener("visibilitychange", schedulePolling);

    const watchConfigs =
      Array.isArray(postgresWatch) && postgresWatch.length > 0
        ? postgresWatch
            .map((w) => ({
              schema: (w && w.schema) || "public",
              table: String((w && w.table) || "").trim(),
              filter:
                w && w.filter != null && String(w.filter).trim()
                  ? String(w.filter).trim()
                  : undefined,
            }))
            .filter((w) => w.table)
        : [...new Set(tables.filter(Boolean))].map((tableName) => ({
            schema: "public",
            table: String(tableName),
            filter: undefined,
          }));

    // Ensure socket connects; join table rooms for optional targeting
    getSocket();
    joinSocketRooms([
      `live:${channelKey}`,
      ...watchConfigs.map((w) => `table:${w.table}`),
    ]);

    const unsubscribe = watchConfigs.length
      ? onDbChange((payload) => {
          if (matchesDbChange(payload, watchConfigs)) {
            triggerRefresh();
          }
        })
      : () => {};

    return () => {
      document.removeEventListener("visibilitychange", schedulePolling);
      if (debounceTimeoutRef.current) {
        clearTimeout(debounceTimeoutRef.current);
      }
      if (pollingIntervalRef.current) {
        clearInterval(pollingIntervalRef.current);
      }
      if (resetPollingRef) resetPollingRef.current = null;
      unsubscribe();
    };
  }, [
    enabled,
    channelKey,
    activeIntervalMs,
    backgroundIntervalMs,
    debounceMs,
    resetPollingRef,
    JSON.stringify(
      Array.isArray(postgresWatch) && postgresWatch.length > 0
        ? postgresWatch
        : tables.filter(Boolean),
    ),
    ...dependencies,
  ]);
};
