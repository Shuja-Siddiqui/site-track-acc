import { configureStore } from "@reduxjs/toolkit";
import siteReducer from "../redux/siteSlice";
import loaderReducer from "../redux/loaderSlice";
import materialReducer from "../redux/totalMaterialSlice";
import productReducer from "../redux/productSlice";
import userReducer from "../redux/userSlice";
import editReducer from "../redux/isEditSlice";

/**
 * Minimal Redux store for the site-ops island.
 * Covers selectors used by Sites / SitiesPage / materials / catalog pages.
 */
export const siteOpsStore = configureStore({
  reducer: {
    site: siteReducer,
    loader: loaderReducer,
    material: materialReducer,
    product: productReducer,
    user: userReducer,
    edit: editReducer,
  },
  // Site pages may stash non-serializable refs; keep warnings quiet in Vite.
  middleware: (getDefaultMiddleware) =>
    getDefaultMiddleware({
      serializableCheck: false,
    }),
});

export default siteOpsStore;
