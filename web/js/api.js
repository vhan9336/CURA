export class ApiError extends Error {
  constructor(message, status = 0, field = null) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.field = field;
  }
}

const fallbackMessage = (status) => {
  if (status === 401) return "Please log in again.";
  if (status === 403) return "This request was blocked. Reload the page and try again.";
  if (status === 429) return "Too many requests. Wait a moment and try again.";
  if (status >= 500) return "The CURA server had a problem. Try again shortly.";
  return "That request did not work. Check the details and try again.";
};

async function request(path, { method = "GET", body, signal } = {}) {
  let response;
  try {
    response = await fetch(path, {
      method,
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: "same-origin",
      cache: "no-store",
      signal
    });
  } catch (error) {
    if (error && error.name === "AbortError") {
      throw error;
    }
    throw new ApiError("CURA could not reach the server. Check your connection and try again.", 0);
  }

  let data = null;
  try {
    data = await response.json();
  } catch (error) {
    data = null;
  }

  if (!response.ok) {
    const message = data && typeof data.error === "string" ? data.error : fallbackMessage(response.status);
    throw new ApiError(message, response.status, data && typeof data.field === "string" ? data.field : null);
  }
  return data;
}

export const api = {
  session: () => request("/api/session"),
  login: (username, password) => request("/api/login", { method: "POST", body: { username, password } }),
  register: (fields) => request("/api/register", { method: "POST", body: fields }),
  logout: () => request("/api/logout", { method: "POST", body: {} }),
  recover: (username, code, newPassword) =>
    request("/api/recover", { method: "POST", body: { username, code, newPassword } }),
  state: () => request("/api/state"),
  history: () => request("/api/history"),
  checkin: (payload) => request("/api/checkin", { method: "POST", body: payload }),
  schedule: (payload) => request("/api/schedule", { method: "POST", body: payload }),
  pauseSchedule: (action, minutes) =>
    request("/api/schedule/pause", { method: "POST", body: { action, minutes } }),
  profile: (fields) => request("/api/profile", { method: "POST", body: fields }),
  alertSettings: (autoAlert, graceMinutes) =>
    request("/api/alert-settings", { method: "POST", body: { autoAlert, graceMinutes } }),
  testAlert: () => request("/api/alerts/test", { method: "POST", body: {} }),
  resendInvite: (id) => request("/api/contacts/resend", { method: "POST", body: { id } }),
  contactConsent: (token) => request(`/api/contact-consent?token=${encodeURIComponent(token)}`),
  contactDecision: (token, decision) =>
    request("/api/contact-consent", { method: "POST", body: { token, decision } }),
  newRecoveryCode: (password) =>
    request("/api/recovery-code", { method: "POST", body: { password } }),
  revokeSessions: () => request("/api/sessions/revoke", { method: "POST", body: {} }),
  exportAccount: () => request("/api/account/export"),
  deleteAccount: (password) => request("/api/account/delete", { method: "POST", body: { password } }),
  introSeen: () => request("/api/intro-seen", { method: "POST", body: {} }),
  chat: (messages, signal) =>
    request("/api/assistant/chat", { method: "POST", body: { messages }, signal })
};
