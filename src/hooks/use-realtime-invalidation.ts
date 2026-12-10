/**
 * Previously subscribed to Supabase Realtime to invalidate React Query caches.
 * All data access goes through the Express API — FE no longer holds Supabase keys.
 * Kept as a no-op so existing page call sites do not need churn.
 */
export type RealtimeTable =
  | "transactions"
  | "accounts"
  | "batch_inventory"
  | "account_payables"
  | "account_receivables";

export function useRealtimeInvalidation(
  _table: RealtimeTable,
  _queryKeyPrefixes: readonly (readonly string[])[],
) {
  // no-op
}
