export type UserRole = "admin" | "accountant" | "purchaser" | "seller";

/** Nav item keys used by sidebar / route guards */
export type NavKey =
  | "dashboard"
  | "account-payables"
  | "account-receivables"
  | "products"
  | "companies"
  | "agencies"
  | "purchasers"
  | "transactions"
  | "accounts"
  | "dailybook-purchase"
  | "dailybook-dispatch"
  | "dailybook-sale"
  | "dailybook-payments"
  | "dailybook-receipts"
  | "dailybook-internal"
  | "report-ar-ledger"
  | "report-ap-ledger"
  | "report-agency-ledger"
  | "report-purchaser-site"
  | "report-trial-balance"
  | "user-management"
  | "migration-balances";

const ALL_ROLES: UserRole[] = ["admin", "accountant", "purchaser", "seller"];

/**
 * Role matrix (Task 3):
 * - admin: full access
 * - accountant: daily books + ledgers + masters + Accounts (balances masked)
 * - purchaser: purchase/dispatch-focused + ops/sales dashboard metrics
 * - seller: sale + receipts + products (existing)
 */
export const ROLE_NAV: Record<NavKey, UserRole[]> = {
  dashboard: ALL_ROLES,
  "account-payables": ["admin", "accountant"],
  "account-receivables": ["admin", "accountant"],
  products: ["admin", "accountant", "purchaser", "seller"],
  companies: ["admin", "accountant"],
  agencies: ["admin", "accountant"],
  purchasers: ["admin", "accountant"],
  transactions: ["admin", "accountant"],
  accounts: ["admin", "accountant"],
  "dailybook-purchase": ["admin", "accountant", "purchaser"],
  "dailybook-dispatch": ["admin", "accountant", "purchaser"],
  "dailybook-sale": ["admin", "accountant", "seller"],
  "dailybook-payments": ["admin", "accountant", "purchaser"],
  "dailybook-receipts": ["admin", "accountant", "seller"],
  "dailybook-internal": ["admin", "accountant"],
  "report-ar-ledger": ["admin", "accountant"],
  "report-ap-ledger": ["admin", "accountant"],
  "report-agency-ledger": ["admin", "accountant"],
  "report-purchaser-site": ["admin", "accountant", "purchaser"],
  /** Trial balance exposes cash/bank figures — admin only */
  "report-trial-balance": ["admin"],
  "user-management": ["admin"],
  /** Temporary cutover tool — admin only; remove after migration */
  "migration-balances": ["admin"],
};

/** Map pathname → nav key for route guards */
export function pathToNavKey(pathname: string): NavKey | null {
  if (pathname === "/" || pathname === "") return "dashboard";
  if (pathname.startsWith("/account-payables")) return "account-payables";
  if (pathname.startsWith("/account-receivables")) return "account-receivables";
  if (pathname.startsWith("/products")) return "products";
  if (pathname.startsWith("/companies")) return "companies";
  if (pathname.startsWith("/agencies")) return "agencies";
  if (pathname.startsWith("/purchasers")) return "purchasers";
  if (pathname.startsWith("/transactions")) return "transactions";
  if (pathname.startsWith("/accounts")) return "accounts";
  if (pathname.startsWith("/dailybook/purchase-invoices")) return "dailybook-purchase";
  if (pathname.startsWith("/dailybook/sale-invoices")) return "dailybook-sale";
  if (pathname.startsWith("/dailybook/client-dispatch")) return "dailybook-dispatch";
  if (pathname.startsWith("/dailybook/payments")) return "dailybook-payments";
  if (pathname.startsWith("/dailybook/receipts")) return "dailybook-receipts";
  if (pathname.startsWith("/internal-operation")) return "dailybook-internal";
  if (pathname.startsWith("/account-reports/account-receviable-ledger")) return "report-ar-ledger";
  if (pathname.startsWith("/account-reports/account-payable-ledger")) return "report-ap-ledger";
  if (pathname.startsWith("/account-reports/agency-ledger")) return "report-agency-ledger";
  if (pathname.startsWith("/account-reports/purchaser-site-ledger")) return "report-purchaser-site";
  if (pathname.startsWith("/account-reports/trial-balance")) return "report-trial-balance";
  if (pathname.startsWith("/user-management")) return "user-management";
  if (pathname.startsWith("/admin/migration-balances")) return "migration-balances";
  return null;
}

export function canAccessNav(role: string | undefined | null, key: NavKey): boolean {
  if (!role) return false;
  const allowed = ROLE_NAV[key];
  if (!allowed) return false;
  return allowed.includes(role as UserRole);
}

export function canAccessPath(role: string | undefined | null, pathname: string): boolean {
  const key = pathToNavKey(pathname);
  if (!key) return true; // unknown paths (invoice detail etc.) — allow if authenticated
  return canAccessNav(role, key);
}

/** Accountant must never see cash/bank balances */
export function shouldMaskAccountBalances(role: string | undefined | null): boolean {
  return role === "accountant";
}
