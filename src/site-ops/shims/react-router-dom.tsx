/**
 * Minimal react-router-dom → wouter shim for the site-ops island.
 */
import React, {
  createContext,
  useContext,
  useMemo,
  type CSSProperties,
  type ReactNode,
} from "react";
import {
  Link as WouterLink,
  useLocation as useWouterLocation,
  useParams as useWouterParams,
} from "wouter";

type NavigateOptions = {
  replace?: boolean;
  state?: unknown;
};

type LocationLike = {
  pathname: string;
  search: string;
  hash: string;
  state: unknown;
  key: string;
};

/** Ephemeral location.state (wouter has no built-in state). */
let pendingNavState: unknown = null;

const OutletContext = createContext<ReactNode>(null);

export function SiteOpsOutletProvider({
  outlet,
  children,
}: {
  outlet?: ReactNode;
  children: ReactNode;
}) {
  return (
    <OutletContext.Provider value={outlet ?? null}>
      {children}
    </OutletContext.Provider>
  );
}

export function Outlet() {
  return <>{useContext(OutletContext)}</>;
}

function resolveNavigateTarget(to: unknown): string {
  if (typeof to === "string") return to;
  if (to && typeof to === "object") {
    const obj = to as { pathname?: string; search?: string; hash?: string };
    const pathname = String(obj.pathname || "");
    let search = String(obj.search || "");
    if (search && !search.startsWith("?")) search = `?${search}`;
    const hash = String(obj.hash || "");
    return `${pathname}${search}${hash}`;
  }
  return String(to ?? "");
}

export function useNavigate() {
  const [, setLocation] = useWouterLocation();

  return (to: string | number | Record<string, unknown>, options: NavigateOptions = {}) => {
    if (typeof to === "number") {
      window.history.go(to);
      return;
    }

    const resolved = resolveNavigateTarget(to);
    const [pathOnly, query = ""] = resolved.split("?");
    const target = query ? `${pathOnly}?${query}` : pathOnly;
    pendingNavState = options.state ?? null;

    if (options.replace) {
      setLocation(target, { replace: true });
    } else {
      setLocation(target);
    }
  };
}

export function useLocation(): LocationLike {
  const [pathname] = useWouterLocation();

  return useMemo(
    () => ({
      pathname,
      search: typeof window !== "undefined" ? window.location.search : "",
      hash: typeof window !== "undefined" ? window.location.hash : "",
      state: pendingNavState,
      key: pathname,
    }),
    [pathname],
  );
}

export function useParams<T extends Record<string, string> = Record<string, string>>() {
  return (useWouterParams() || {}) as T;
}

type LinkProps = {
  to?: string;
  href?: string;
  replace?: boolean;
  className?: string;
  style?: CSSProperties;
  children?: ReactNode;
  onClick?: (e: React.MouseEvent) => void;
  [key: string]: unknown;
};

export function Link({ to, href, children, ...rest }: LinkProps) {
  const target = (to ?? href ?? "/") as string;
  return (
    <WouterLink href={target} {...rest}>
      {children}
    </WouterLink>
  );
}

type NavLinkProps = LinkProps & {
  className?: string | ((args: { isActive: boolean }) => string);
  style?: CSSProperties | ((args: { isActive: boolean }) => CSSProperties);
  end?: boolean;
};

export function NavLink({ to, href, className, style, end, children, ...rest }: NavLinkProps) {
  const [pathname] = useWouterLocation();
  const target = String(to ?? href ?? "/");
  const pathOnly = target.split("?")[0];
  const isActive = end
    ? pathname === pathOnly
    : pathname === pathOnly || pathname.startsWith(`${pathOnly}/`);

  const resolvedClass =
    typeof className === "function" ? className({ isActive }) : className;
  const resolvedStyle =
    typeof style === "function" ? style({ isActive }) : style;

  return (
    <WouterLink href={target} className={resolvedClass} style={resolvedStyle} {...rest}>
      {children}
    </WouterLink>
  );
}

/** No-op stubs for any leftover RRD imports. */
export function Navigate({ to, replace }: { to: string; replace?: boolean }) {
  const navigate = useNavigate();
  React.useEffect(() => {
    navigate(to, { replace });
  }, [to, replace, navigate]);
  return null;
}

export function Routes({ children }: { children?: ReactNode }) {
  return <>{children}</>;
}

export function Route({ element }: { path?: string; element?: ReactNode }) {
  return <>{element}</>;
}

export default {
  Link,
  NavLink,
  Outlet,
  Navigate,
  Routes,
  Route,
  useNavigate,
  useLocation,
  useParams,
  SiteOpsOutletProvider,
};
