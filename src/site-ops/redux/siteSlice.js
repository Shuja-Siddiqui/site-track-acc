import { createSlice } from "@reduxjs/toolkit";

const siteSlice = createSlice({
  name: "site",
  initialState: {
    site: null,
  },
  reducers: {
    setSiteName: (state, action) => {
      state.siteName = action.payload;
    },
    clearSiteName: (state) => {
      state.siteName = null;
    },
  },
});

export const { setSiteName, clearSiteName } = siteSlice.actions;

export default siteSlice.reducer;
