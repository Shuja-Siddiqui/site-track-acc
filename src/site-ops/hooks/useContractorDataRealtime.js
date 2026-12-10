import { useMemo } from "react";
import { useLiveTableUpdates } from "./useLiveTableUpdates";

/**
 * Socket.IO + polling for site-scoped ContractorData rows.
 */
export const useContractorDataRealtime = ({
  siteId,
  refresh,
  enabled = true,
  channelKey = "contractor-data",
  resetPollingRef,
}) => {
  const postgresWatch = useMemo(() => {
    if (!Number.isFinite(siteId) || siteId <= 0) return [];

    const contractorTable =
      process.env.REACT_APP_SUPABASE_CONTRACTOR_DATA_TABLE || "ContractorData";

    return [
      {
        schema: "public",
        table: contractorTable,
        filter: `siteId=eq.${siteId}`,
      },
    ];
  }, [siteId]);

  useLiveTableUpdates({
    refresh,
    channelKey: `${channelKey}-${siteId}`,
    postgresWatch,
    tables: [],
    enabled: Boolean(enabled && Number.isFinite(siteId) && siteId > 0),
    dependencies: [siteId, enabled],
    resetPollingRef,
  });
};
