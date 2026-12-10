/**
 * Bridge Procure auth (accessToken + AuthContext user) into the localStorage
 * shape Site Tracking pages expect (`token`, `user`, `role`, `isEdit`).
 */

const ACCESS_TOKEN_KEY = "accessToken";

/** Map stored roles onto ST gate strings. */
export function mapProcureRoleToSiteOps(role) {
  const r = String(role || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "_");
  if (r === "accountant" || r === "account") return "account";
  // Legacy ST elevated role → Procure admin (global)
  if (r === "super_admin") return "admin";
  if (
    r === "admin" ||
    r === "director" ||
    r === "purchaser" ||
    r === "seller" ||
    r === "qa" ||
    r === "supervisor" ||
    r === "sr_engineer"
  ) {
    return r;
  }
  return r || "seller";
}

export function syncProcureAuthToSiteOps(user) {
  try {
    const accessToken = localStorage.getItem(ACCESS_TOKEN_KEY);
    if (accessToken) {
      localStorage.setItem("token", accessToken);
    }

    if (!user) return;

    const role = mapProcureRoleToSiteOps(user.role);
    const stUser = {
      data: {
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          role,
          phone: user.phone ?? null,
          cnic: user.cnic ?? "",
          gender: user.gender ?? "",
          purchaserAllProducts: Boolean(user.purchaser_all_products),
          alreadyAssigned: Boolean(user.already_assigned),
          isEdit: Boolean(user.is_edit),
        },
      },
      role,
    };

    localStorage.setItem("user", JSON.stringify(stUser));
    localStorage.setItem("role", JSON.stringify(role));

    // Admin always editable; director/others honor DB is_edit (director owns assigned sites).
    const elevated = role === "admin";
    const canEdit = elevated || Boolean(user.is_edit) || role === "director";
    localStorage.setItem("isEdit", JSON.stringify(canEdit));
  } catch (err) {
    console.warn("[site-ops] auth bridge failed:", err);
  }
}

export function clearSiteOpsAuthMirror() {
  ["token", "user", "role", "isEdit"].forEach((key) => {
    try {
      localStorage.removeItem(key);
    } catch {
      /* ignore */
    }
  });
}

/** Resolve Bearer token for site-ops axios helpers. Prefer live accessToken. */
export function resolveSiteOpsToken(explicit) {
  const normalize = (val) => {
    if (val == null) return null;
    const s = String(val).trim();
    if (!s || s === "null" || s === "undefined") return null;
    return s;
  };
  try {
    if (typeof window !== "undefined") {
      const live =
        normalize(window.localStorage.getItem(ACCESS_TOKEN_KEY)) ||
        normalize(window.localStorage.getItem("token"));
      if (live) return live;
    }
  } catch {
    /* ignore */
  }
  return normalize(explicit);
}
