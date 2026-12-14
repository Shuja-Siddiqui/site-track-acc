import { useEffect } from "react";
import { useSelector } from "react-redux";
import { useLocation } from "wouter";
import { useActiveSite } from "@/contexts/active-site-context";

/**
 * Bridges site-ops Redux `site.siteName` into Procure's ActiveSiteContext
 * so the main sidebar can show old-ST-style SITE SCOPE quick links.
 */
export function SyncActiveSite() {
  const [location] = useLocation();
  const siteName = useSelector((state) => state?.site?.siteName);
  const { setActiveSite, clearActiveSite } = useActiveSite();

  useEffect(() => {
    const match = String(location || "").match(/^\/site-ops\/(\d+)(?:\/|$)/);
    if (!match) {
      clearActiveSite();
      return;
    }

    const routeId = Number(match[1]);
    if (!Number.isFinite(routeId) || routeId <= 0) {
      clearActiveSite();
      return;
    }

    const reduxId = Number(siteName?.id);
    const name =
      Number.isFinite(reduxId) && reduxId === routeId && siteName?.name
        ? String(siteName.name)
        : `Site #${routeId}`;

    setActiveSite({ id: routeId, name });
  }, [location, siteName, setActiveSite, clearActiveSite]);

  return null;
}
