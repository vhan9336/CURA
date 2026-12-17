import { initDialogs, openDialog } from "./dialogs.js";
import { $ } from "./dom.js";
import { initLanding } from "./landing.js";
import { initMotion, refreshMotion } from "./motion.js";
import { initTheme } from "./theme.js";
import "./live.js";

function wireDialogs() {
  const siteButton = $("[data-open-site-menu]");
  if (siteButton) {
    siteButton.addEventListener("click", () => openDialog($("#site-menu")));
  }
}

function showPreview() {
  document.documentElement.classList.add("is-preview");
  document.body.classList.remove("app-mode");
  const app = $("#app-root");
  if (app) app.hidden = true;
  window.requestAnimationFrame(refreshMotion);
}

initTheme();
initDialogs();
initMotion();
initLanding();
wireDialogs();
showPreview();
