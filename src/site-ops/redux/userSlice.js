import { createSlice } from "@reduxjs/toolkit";

const initialState = {
  list: [], // stores all users
  currentUser: null,
};

const userSlice = createSlice({
  name: "user",
  initialState,
  reducers: {
    setUserList: (state, action) => {
      state.list = action.payload; // set users array
    },
    setCurrentUser: (state, action) => {
      state.currentUser = action.payload || null;
    },
  },
});

export const { setUserList, setCurrentUser } = userSlice.actions;
export default userSlice.reducer;
