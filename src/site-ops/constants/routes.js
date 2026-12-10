/** Base path for the site-ops island inside Procure. */
export const SITE_OPS_BASE = "/site-ops";

export const siteOpsPath = {
  list: SITE_OPS_BASE,
  management: `${SITE_OPS_BASE}/management`,
  site: (id) => `${SITE_OPS_BASE}/${id}`,
  materials: (id) => `${SITE_OPS_BASE}/${id}/materials`,
  uploadFile: (id) => `${SITE_OPS_BASE}/${id}/upload-file`,
  /** Product CRUD lives in Procure — not a site-ops catalog page. */
  products: "/products",
  stages: `${SITE_OPS_BASE}/catalog/stages`,
};
