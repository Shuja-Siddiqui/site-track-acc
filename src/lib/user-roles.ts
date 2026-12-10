/** Unified login roles: Procure finance + Site Tracking ops. */
export const APP_USER_ROLES = [
  "admin",
  "director",
  "seller",
  "purchaser",
  "accountant",
  "qa",
  "supervisor",
  "sr_engineer",
] as const;

export type AppUserRole = (typeof APP_USER_ROLES)[number];

/** Create/edit/filter options with labels from both products. */
export const USER_ROLE_OPTIONS: { value: AppUserRole; label: string; hint?: string }[] = [
  { value: "admin", label: "Admin", hint: "Full Procure + all sites (replaces Super Admin)" },
  { value: "director", label: "Director", hint: "Owned / assigned sites only" },
  { value: "seller", label: "Seller", hint: "Procure sales" },
  { value: "purchaser", label: "Purchaser", hint: "Site + Procure purchasing" },
  { value: "accountant", label: "Accountant", hint: "Finance / site account stage" },
  { value: "qa", label: "QS / QA", hint: "Site quantity survey / QA" },
  { value: "supervisor", label: "Site Supervisor", hint: "Site operations" },
  { value: "sr_engineer", label: "Sr. Engineer", hint: "Site senior engineer" },
];

const ROLE_LABELS: Record<string, string> = Object.fromEntries(
  USER_ROLE_OPTIONS.map((o) => [o.value, o.label])
);

ROLE_LABELS.super_admin = "Admin";
ROLE_LABELS.account = "Accountant";
ROLE_LABELS.qs = "QS / QA";

export function formatUserRole(role: string | null | undefined): string {
  const key = String(role || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "_");
  if (!key) return "—";
  return ROLE_LABELS[key] || key.replace(/_/g, " ");
}

export function normalizeCreateRole(role: unknown): string {
  const r = String(role || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "_");
  if (r === "account") return "accountant";
  if (r === "qs") return "qa";
  if (r === "super_admin") return "admin";
  if (r === "site_supervisor" || r === "site-supervisor") return "supervisor";
  if (r === "sr.engineer" || r === "srengineer" || r === "senior_engineer") return "sr_engineer";
  return r;
}
