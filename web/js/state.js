const SIGNED_IN_HINT = "cura.signedIn";

export const state = {
  user: null,
  view: "overview",
  monitoring: false,
  checkinOpen: false,
  chat: []
};

export function setUser(user) {
  state.user = user;
  try {
    if (user) {
      localStorage.setItem(SIGNED_IN_HINT, "1");
    } else {
      localStorage.removeItem(SIGNED_IN_HINT);
    }
  } catch (error) {
    // Storage is optional.
  }
  if (!user) {
    state.chat = [];
  }
}

export function clearSignedInHint() {
  try {
    localStorage.removeItem(SIGNED_IN_HINT);
  } catch (error) {
    // Storage is optional.
  }
}

export function refreshUserFrom(payload) {
  if (payload && payload.user) {
    state.user = payload.user;
  }
}
