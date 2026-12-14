import { useEffect } from "react";
import { Provider, useDispatch } from "react-redux";
import { Redirect, Route, Switch } from "wouter";
import { ToastContainer } from "react-toastify";
import "react-toastify/dist/ReactToastify.css";

import { siteOpsStore } from "./shims/redux-site";
import { SiteOpsOutletProvider } from "./shims/react-router-dom";
import { syncProcureAuthToSiteOps } from "./shims/authBridge";
import { setupAxiosAuth } from "./api/axiosSetup";
import { TOAST_POSITION } from "./shims/toast";
import { getAllProduct } from "./api/product";
import { setProductList } from "./redux/productSlice";
import { SyncActiveSite } from "./components/SyncActiveSite";

import { Sites } from "./pages/Sites";
import { SitiesPage } from "./pages/SitiesPage";
import { SiteManagement } from "./pages/SiteManagement";
import { MaterialRequestPage } from "./pages/MaterialRequestPage";
import { UploadFilesPage } from "./pages/UploadFilesPage";
import { Stages } from "./pages/Stages";

let axiosReady = false;

// CRA leftovers use process.env.REACT_APP_* (with || defaults). Vite has no process.
if (typeof globalThis.process === "undefined") {
  globalThis.process = { env: {} };
} else if (!globalThis.process.env) {
  globalThis.process.env = {};
}

function ensureSiteOpsRuntime(user) {
  if (!axiosReady) {
    setupAxiosAuth();
    axiosReady = true;
  }

  syncProcureAuthToSiteOps(user);
}

/**
 * Mirror ST App.js: preload product catalog into Redux so StageFileUpload /
 * StageMaterialData can resolve productId → name/unit when stages autofill.
 */
function SiteOpsProductBootstrap() {
  const dispatch = useDispatch();

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      const token = localStorage.getItem("token");
      if (!token) return;
      try {
        const res = await getAllProduct(token);
        if (cancelled) return;
        if (res?.status === 200 && Array.isArray(res?.data)) {
          dispatch(setProductList(res.data));
        }
      } catch (err) {
        console.error("[site-ops] failed to preload products", err);
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [dispatch]);

  return null;
}

/**
 * Optional: pass Procure `useAuth().user` so ST localStorage mirrors stay in sync.
 */
export function SiteOpsProviders({ children, user = null }) {
  // Sync before children render so pages can safely read localStorage.user/role.
  ensureSiteOpsRuntime(user);

  useEffect(() => {
    ensureSiteOpsRuntime(user);
  }, [user]);

  return (
    <Provider store={siteOpsStore}>
      <SiteOpsProductBootstrap />
      <SyncActiveSite />
      {children}
      <ToastContainer
        position={TOAST_POSITION}
        newestOnTop
        closeOnClick
        pauseOnHover
        draggable={false}
        theme="light"
      />
    </Provider>
  );
}

/** Nested materials route — SitiesPage renders `<Outlet />` for this path. */
function SiteMaterialsLayout() {
  return (
    <SiteOpsOutletProvider outlet={<MaterialRequestPage />}>
      <SitiesPage />
    </SiteOpsOutletProvider>
  );
}

function SiteUploadLayout() {
  return (
    <SiteOpsOutletProvider outlet={<UploadFilesPage />}>
      <SitiesPage />
    </SiteOpsOutletProvider>
  );
}

/** Legacy ST products catalog → Procure Products (single source of truth). */
function RedirectToProcureProducts() {
  return <Redirect to="/products" />;
}

/**
 * Wouter route fragment for App.tsx to mount under authenticated layout.
 *
 * Routes:
 * - /site-ops → Sites list
 * - /site-ops/management → SiteManagement
 * - /site-ops/catalog/products → redirect to Procure /products
 * - /site-ops/catalog/stages → Stages
 * - /site-ops/:id → SitiesPage
 * - /site-ops/:id/materials → MaterialRequestPage (via Outlet)
 * - /site-ops/:id/upload-file → UploadFilesPage (via Outlet)
 */
export function SiteOpsRoutes() {
  return (
    <Switch>
      <Route path="/site-ops" component={Sites} />
      <Route path="/site-ops/management" component={SiteManagement} />
      <Route
        path="/site-ops/catalog/products"
        component={RedirectToProcureProducts}
      />
      <Route path="/site-ops/catalog/stages" component={Stages} />
      <Route path="/site-ops/:id/materials" component={SiteMaterialsLayout} />
      <Route path="/site-ops/:id/upload-file" component={SiteUploadLayout} />
      <Route path="/site-ops/:id" component={SitiesPage} />
    </Switch>
  );
}

/**
 * Full module: providers + routes. App can use either this or
 * `<SiteOpsProviders><SiteOpsRoutes /></SiteOpsProviders>`.
 */
export default function SiteOpsModule({ user = null }) {
  return (
    <SiteOpsProviders user={user}>
      <SiteOpsRoutes />
    </SiteOpsProviders>
  );
}

export {
  Sites,
  SitiesPage,
  SiteManagement,
  MaterialRequestPage,
  UploadFilesPage,
  Stages,
};
