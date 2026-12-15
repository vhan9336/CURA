import { api } from "./api.js";
import { $, $$ } from "./dom.js";
import { closeDialog, openDialog } from "./dialogs.js";
import { state } from "./state.js";

const DIALOG = $("#welcome-dialog");
const SLIDES = $$("[data-welcome-slide]");
const DOTS = $("[data-welcome-dots]");
const COUNT = $("[data-welcome-count]");
const BACK = $("[data-welcome-back]");
const NEXT = $("[data-welcome-next]");
const SKIP = $("[data-welcome-skip]");

let index = 0;
let finished = false;

function render() {
  SLIDES.forEach((slide, slideIndex) => {
    slide.hidden = slideIndex !== index;
  });
  if (DOTS) {
    DOTS.replaceChildren();
    SLIDES.forEach((slide, dotIndex) => {
      const dot = document.createElement("span");
      if (dotIndex === index) {
        dot.classList.add("is-on");
      }
      DOTS.append(dot);
    });
  }
  if (COUNT) {
    COUNT.textContent = `${index + 1} of ${SLIDES.length}`;
  }
  if (BACK) {
    BACK.disabled = index === 0;
  }
  if (NEXT) {
    NEXT.textContent = index === SLIDES.length - 1 ? "Get started" : "Next";
  }
}

async function finish() {
  if (finished) {
    return;
  }
  finished = true;
  if (state.user) {
    state.user.introShown = true;
  }
  closeDialog(DIALOG);
  try {
    await api.introSeen();
  } catch (error) {
    // The walkthrough can show again only if the save failed.
  }
}

function open() {
  if (!DIALOG) {
    return;
  }
  finished = false;
  index = 0;
  render();
  openDialog(DIALOG);
  window.requestAnimationFrame(() => NEXT?.focus());
}

export function initWelcome() {
  if (!DIALOG) {
    return;
  }
  render();

  BACK?.addEventListener("click", () => {
    if (index > 0) {
      index -= 1;
      render();
    }
  });

  NEXT?.addEventListener("click", () => {
    if (index === SLIDES.length - 1) {
      finish();
    } else {
      index += 1;
      render();
    }
  });

  SKIP?.addEventListener("click", finish);

  DIALOG.addEventListener("close", () => {
    if (!finished) {
      finish();
    }
  });
}

export function openWelcome() {
  open();
}
