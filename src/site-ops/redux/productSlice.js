import { createSlice } from "@reduxjs/toolkit";

const initialState = {
  list: [], // stores all users
};

const productSlice = createSlice({
  name: "product",
  initialState,
  reducers: {
    setProductList: (state, action) => {
      state.list = action.payload; // set users array
    },
  },
});

export const { setProductList } = productSlice.actions;
export default productSlice.reducer;
