import { createSlice } from "@reduxjs/toolkit";

const initialState = {
  material_list: [], // stores all users
};

const materialSlice = createSlice({
  name: "material",
  initialState,
  reducers: {
    setMaterialList: (state, action) => {
      state.list = action.payload; // set materials array
    },
  },
});

export const { setMaterialList } = materialSlice.actions;
export default materialSlice.reducer;
