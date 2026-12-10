import { createSlice } from "@reduxjs/toolkit";

function readIsEditFlag() {
  try {
    const raw = localStorage.getItem("isEdit");
    if (raw == null || raw === "") return false;
    return Boolean(JSON.parse(raw));
  } catch {
    return false;
  }
}

const editSlice = createSlice({
  name: "edit",
  initialState: {
    isEdit: readIsEditFlag(),
  },
  reducers: {
    setIsEdit: (state, action) => {
      state.isEdit = action.payload;
    },
    clearIsEdit: (state) => {
      state.isEdit = false;
    },
  },
});

export const { setIsEdit, clearIsEdit } = editSlice.actions;
export default editSlice.reducer;
