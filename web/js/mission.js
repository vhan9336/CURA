import { initDialogs, openDialog } from "./dialogs.js";
import { $ } from "./dom.js";
import { initGallery } from "./gallery.js";
import { initIntro } from "./intro.js";

function wireMenu() {
  const button = $("[data-open-site-menu]");
  if (button) {
    button.addEventListener("click", () => openDialog($("#site-menu")));
  }
}

initDialogs();
wireMenu();
initIntro();
initGallery();
