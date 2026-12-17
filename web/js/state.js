export const state = {
  user: null,
  view: "overview",
  monitoring: false,
  checkinOpen: false,
  chat: []
};

export function setUser(user) {
  state.user = user;
  if (!user) {
    state.chat = [];
  }
}

export function refreshUserFrom(payload) {
  if (payload && payload.user) {
    state.user = payload.user;
  }
}
