import { useMemo } from "react";
import { useLiveTableUpdates } from "./useLiveTableUpdates";

/**
 * Socket.IO + polling for site-scoped total / stage / contractor material rows.
 * Table names default to Prisma model names (MaterialTotal, StageMaterial, ContractorData).
 */
export const useStageTotalMaterialRealtime = ({
  siteId,
  refresh,
  enabled = true,
  channelKey = "stage-total-material",
  resetPollingRef,
  /** "total" | "extra" | "all" — only watch tables needed for the active section */
  watchMode = "all",
}) => {
  const postgresWatch = useMemo(() => {
    if (!Number.isFinite(siteId) || siteId <= 0) return [];

    const materialTotalTable =
      process.env.REACT_APP_SUPABASE_TOTAL_MATERIALS_TABLE || "MaterialTotal";
    const stageMaterialTable =
      process.env.REACT_APP_SUPABASE_STAGE_MATERIALS_TABLE || "StageMaterial";
    const contractorTable =
      process.env.REACT_APP_SUPABASE_CONTRACTOR_DATA_TABLE || "ContractorData";

    const siteFilter = `siteId=eq.${siteId}`;
    const watches = [];

    if (watchMode === "all" || watchMode === "total") {
      watches.push({
        schema: "public",
        table: materialTotalTable,
        filter: siteFilter,
      });
      watches.push({
        schema: "public",
        table: contractorTable,
        filter: siteFilter,
      });
    }
    if (watchMode === "all" || watchMode === "extra") {
      watches.push({
        schema: "public",
        table: stageMaterialTable,
        filter: siteFilter,
      });
    }

    return watches;
  }, [siteId, watchMode]);

  useLiveTableUpdates({
    refresh,
    channelKey: `${channelKey}-${siteId}`,
    postgresWatch,
    tables: [],
    enabled: Boolean(enabled && Number.isFinite(siteId) && siteId > 0),
    dependencies: [siteId, enabled, watchMode],
    resetPollingRef,
  });
};
