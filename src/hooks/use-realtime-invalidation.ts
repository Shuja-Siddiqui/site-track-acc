import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { getSupabase } from "@/lib/supabaseClient";

/**
 * Subscribe to Supabase Realtime postgres_changes and invalidate React Query caches.
 * No-op when VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY are unset.
 */
export function useRealtimeInvalidation(
  table: "transactions" | "accounts",
  queryKeyPrefixes: readonly (readonly string[])[],
) {
  const queryClient = useQueryClient();

  useEffect(() => {
    const supabase = getSupabase();
    if (!supabase) return;

    const channel = supabase
      .channel(`procure-realtime-${table}-${Date.now()}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table },
        () => {
          for (const prefix of queryKeyPrefixes) {
            queryClient.invalidateQueries({ queryKey: [...prefix] });
          }
        },
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [table, queryClient, queryKeyPrefixes]);
}
