/** Procure finance roles. */
export type ProcureFinanceRole = "admin" | "accountant" | "purchaser" | "seller";

/**
 * App roles: Procure finance + director (site-ops ownership) + operational site roles.
 * Legacy `super_admin` normalizes to `admin`.
 */
export type UserRole =
  | ProcureFinanceRole
  | "director"
  | "qa"
  | "supervisor"
  | "sr_engineer";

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
  | "migration-balances"
  | "site-ops-sites"
  | "site-ops-management"
  | "site-ops-stages";

const ALL_FINANCE: ProcureFinanceRole[] = ["admin", "accountant", "purchaser", "seller"];

/**
 * Admin = global (all Procure finance + all Site Tracking).
 * Director = Site Tracking only (server scopes to owned/assigned sites).
 * Other finance roles keep existing Procure matrix + site-ops where listed.
 */
export const ROLE_NAV: Record<NavKey, UserRole[]> = {
  dashboard: [...ALL_FINANCE, "director", "qa", "supervisor", "sr_engineer"],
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
  "report-trial-balance": ["admin"],
  "user-management": ["admin"],
  "migration-balances": ["admin"],
  "site-ops-sites": [
    "admin",
    "accountant",
    "purchaser",
    "seller",
    "director",
    "qa",
    "supervisor",
    "sr_engineer",
  ],
  "site-ops-management": ["admin", "accountant", "director"],
  // Match ST Catalog Stages access (Sidebar hasAccountingAccess includes qa).
  // Products are managed only via Procure `products` nav — not site-ops.
  "site-ops-stages": ["admin", "accountant", "director", "qa"],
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
  if (pathname.startsWith("/site-ops/management")) return "site-ops-management";
  // Legacy URL redirects to /products; guard as Procure products if hit before redirect.
  if (pathname.startsWith("/site-ops/catalog/products")) return "products";
  if (pathname.startsWith("/site-ops/catalog/stages")) return "site-ops-stages";
  if (pathname.startsWith("/site-ops")) return "site-ops-sites";
  return null;
}

export function normalizeRole(role: string | undefined | null): UserRole | "" {
  const r = String(role || "").trim().toLowerCase().replace(/\s+/g, "_");
  if (r === "account") return "accountant";
  // Legacy ST elevated role → Procure admin
  if (r === "super_admin") return "admin";
  return r as UserRole;
}

export function canAccessNav(role: string | undefined | null, key: NavKey): boolean {
  if (!role) return false;
  const allowed = ROLE_NAV[key];
  if (!allowed) return false;
  return allowed.includes(normalizeRole(role) as UserRole);
}

export function canAccessPath(role: string | undefined | null, pathname: string): boolean {
  const key = pathToNavKey(pathname);
  if (!key) return true;
  if (key === "dashboard") {
    const r = normalizeRole(role);
    if (r === "qa" || r === "supervisor" || r === "sr_engineer" || r === "director") {
      return true;
    }
  }
  return canAccessNav(role, key);
}

/** Accountant must never see cash/bank balances */
export function shouldMaskAccountBalances(role: string | undefined | null): boolean {
  return normalizeRole(role) === "accountant";
}
