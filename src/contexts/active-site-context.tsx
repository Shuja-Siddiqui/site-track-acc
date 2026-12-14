import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";

export type ActiveSite = {
  id: number;
  name: string;
} | null;

type ActiveSiteContextValue = {
  activeSite: ActiveSite;
  setActiveSite: (site: ActiveSite) => void;
  clearActiveSite: () => void;
};

const ActiveSiteContext = createContext<ActiveSiteContextValue | undefined>(
  undefined,
);

export function ActiveSiteProvider({ children }: { children: ReactNode }) {
  const [activeSite, setActiveSiteState] = useState<ActiveSite>(null);

  const setActiveSite = useCallback((site: ActiveSite) => {
    setActiveSiteState(site);
  }, []);

  const clearActiveSite = useCallback(() => {
    setActiveSiteState(null);
  }, []);

  const value = useMemo(
    () => ({ activeSite, setActiveSite, clearActiveSite }),
    [activeSite, setActiveSite, clearActiveSite],
  );

  return (
    <ActiveSiteContext.Provider value={value}>
      {children}
    </ActiveSiteContext.Provider>
  );
}

export function useActiveSite() {
  const ctx = useContext(ActiveSiteContext);
  if (!ctx) {
    throw new Error("useActiveSite must be used within an ActiveSiteProvider");
  }
  return ctx;
}
