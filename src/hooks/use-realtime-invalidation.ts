import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { getSupabase } from "@/lib/supabaseClient";

export type RealtimeTable =
  | "transactions"
  | "accounts"
  | "batch_inventory"
  | "account_payables"
  | "account_receivables";

/**
 * Subscribe to Supabase Realtime postgres_changes and refetch React Query caches.
 * No-op when VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY are unset.
 */
export function useRealtimeInvalidation(
  table: RealtimeTable,
  queryKeyPrefixes: readonly (readonly string[])[],
) {
  const queryClient = useQueryClient();

  useEffect(() => {
    const supabase = getSupabase();
    if (!supabase) {
      if (import.meta.env.DEV) {
        console.warn(
          `[realtime] Supabase client unavailable — check VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY (restart Vite after .env changes). Skipping "${table}".`,
        );
      }
      return;
    }

    // Unique channel per mount — avoid collisions when parent + child both subscribe.
    const channel = supabase
      .channel(`procure-realtime-${table}-${crypto.randomUUID()}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table },
        (payload) => {
          if (import.meta.env.DEV) {
            console.debug(`[realtime] ${table} ${payload.eventType}`);
          }
          for (const prefix of queryKeyPrefixes) {
            // refetchType all: update inactive dashboard Balance while user is on
            // sale/purchase invoices (company freight debit / split share).
            void queryClient.invalidateQueries({
              queryKey: [...prefix],
              refetchType: "all",
            });
          }
        },
      )
      .subscribe((status) => {
        if (!import.meta.env.DEV) return;
        if (status === "SUBSCRIBED") {
          console.info(`[realtime] subscribed: ${table}`);
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
          console.warn(`[realtime] ${table} status: ${status}`);
        }
      });

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [table, queryClient, queryKeyPrefixes]);
}
