import { api } from "./api.js";
import { initApp, showApp, hideApp } from "./app.js";
import "./live.js";
import { initAuth, openAuth } from "./auth.js";
import { initCheckin } from "./checkin.js";
import { closeAllDialogs, initDialogs, openDialog } from "./dialogs.js";
import { $, toast } from "./dom.js";
import { initMotion, refreshMotion } from "./motion.js";
import { initSchedule } from "./schedule.js";
import { initTheme } from "./theme.js";
import { initWelcome } from "./welcome.js";

let loggingOut = false;
const appEntry = new URLSearchParams(window.location.search).get("app") === "1";

async function logOut({ expired = false } = {}) {
  if (loggingOut) {
    return;
  }
  loggingOut = true;
  try {
    if (!expired) {
      try {
        await api.logout();
      } catch (error) {
        // The local session still ends.
      }
    }
    hideApp();
    window.requestAnimationFrame(refreshMotion);
    toast(expired ? "Your session ended. Please log in again." : "Signed out. Sound monitoring stopped.");
    if (expired) {
      window.setTimeout(() => openAuth("login"), 280);
    }
  } finally {
    loggingOut = false;
  }
}

function handleAuthSuccess(user) {
  if (!user) {
    return;
  }
  showApp(user);
}

function wireAuthTriggers() {
  document.addEventListener("click", (event) => {
    const trigger = event.target.closest("[data-open-auth]");
    if (!trigger) {
      return;
    }
    event.preventDefault();
    closeAllDialogs();
    openAuth(trigger.dataset.openAuth === "register" ? "register" : "login");
  });
}

function wireDialogs() {
  const siteButton = $("[data-open-site-menu]");
  if (siteButton) {
    siteButton.addEventListener("click", () => openDialog($("#site-menu")));
  }
}

async function boot() {
  try {
    const data = await api.session();
    if (data?.user) {
      showApp(data.user);
    } else {
      document.documentElement.classList.remove("app-hint");
      document.body.classList.remove("app-mode");
      const app = $("#app-root");
      if (app) app.hidden = true;
      window.requestAnimationFrame(refreshMotion);
      if (appEntry) {
        window.setTimeout(() => openAuth("login"), 120);
      }
    }
  } catch (error) {
    document.documentElement.classList.remove("app-hint");
    document.body.classList.remove("app-mode");
    const app = $("#app-root");
    if (app) app.hidden = true;
    window.requestAnimationFrame(refreshMotion);
    toast("CURA could not reach the server. Reload the page to try again.", "error");
  }
}

initTheme();
initDialogs();
initCheckin();
initSchedule();
initWelcome();
initApp({ onLogout: logOut });
initAuth({ onSuccess: handleAuthSuccess });
initMotion();
wireAuthTriggers();
wireDialogs();
boot();
