import { $, $$ } from "./dom.js";

let previousOverflow = "";

function syncTriggers() {
  $$("dialog").forEach((dialog) => {
    const expanded = dialog.open ? "true" : "false";
    $$(`[aria-controls="${dialog.id}"]`).forEach((button) => {
      button.setAttribute("aria-expanded", expanded);
    });
  });
}

function syncScrollLock() {
  const anyOpen = $$("dialog[open]").length > 0;
  if (anyOpen) {
    if (document.body.style.overflow !== "hidden") {
      previousOverflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
    }
  } else {
    document.body.style.overflow = previousOverflow;
    previousOverflow = "";
  }
}

export function openDialog(dialog) {
  if (!dialog) {
    return;
  }
  if (!dialog.open) {
    $$("dialog[open]").forEach((other) => {
      if (other !== dialog) {
        other.close();
      }
    });
    if (typeof dialog.showModal === "function") {
      dialog.showModal();
    } else {
      dialog.setAttribute("open", "");
    }
  }
  syncTriggers();
  syncScrollLock();
}

export function closeDialog(dialog) {
  if (!dialog) {
    return;
  }
  if (dialog.open) {
    if (typeof dialog.close === "function") {
      dialog.close();
    } else {
      dialog.removeAttribute("open");
    }
  }
  syncTriggers();
  syncScrollLock();
}

export function closeAllDialogs() {
  $$("dialog[open]").forEach((dialog) => {
    if (typeof dialog.close === "function") {
      dialog.close();
    } else {
      dialog.removeAttribute("open");
    }
  });
  syncTriggers();
  syncScrollLock();
}

export function initDialogs() {
  $$("dialog").forEach((dialog) => {
    dialog.addEventListener("close", () => {
      syncTriggers();
      syncScrollLock();
    });
    dialog.addEventListener("click", (event) => {
      if (event.target === dialog) {
        closeDialog(dialog);
      }
    });
  });

  document.addEventListener("click", (event) => {
    const closer = event.target.closest("[data-close-dialog]");
    if (!closer) {
      return;
    }
    const dialog = closer.closest("dialog");
    if (!dialog) {
      return;
    }
    if (closer.matches("a[href]")) {
      // Let the anchor navigate after the menu closes.
      window.setTimeout(() => closeDialog(dialog), 0);
      return;
    }
    event.preventDefault();
    closeDialog(dialog);
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      const open = $("dialog[open]");
      if (open) {
        event.preventDefault();
        closeDialog(open);
      }
    }
  });
}
