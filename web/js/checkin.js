import { api } from "./api.js";
import { $, el, icon, setStatus, toast } from "./dom.js";
import { closeDialog, openDialog } from "./dialogs.js";
import { state } from "./state.js";

const DIALOG = $("#checkin-dialog");
const QUESTION = $("[data-checkin-question]");
const HELP = $("[data-checkin-help-panel]");
const STATUS = $("[data-checkin-status]");
const KICKER = $("#checkin-kicker");
const TITLE = $("#checkin-title");
const BODY = $("[data-checkin-body]");
const OK_LABEL = $("[data-checkin-ok-label]");
const OK_BUTTON = $("[data-checkin-ok]");
const HELP_BUTTON = $("[data-checkin-help]");
const HELP_CONTACTS = $("[data-help-contacts]");
const HELP_MESSAGE = $("[data-help-message]");
const HELP_BACK = $("[data-help-back]");
const COPY_HELP = $("[data-copy-help]");

let kind = "routine";
let contacts = [];
let message = "";

function helpText() {
  const name = state.user?.name || "A CURA user";
  const label = kind === "sound" ? "sound alert" : "routine check-in";
  return `CURA alert: ${name} tapped ‘I need help’ during a ${label}. Please check on them as soon as possible. If there is immediate danger, contact local emergency services.`;
}

function resetQuestion() {
  QUESTION?.removeAttribute("hidden");
  HELP?.setAttribute("hidden", "");
  if (DIALOG) DIALOG.setAttribute("aria-labelledby", "checkin-title");
  setStatus(STATUS, "");
}

function showHelp() {
  QUESTION?.setAttribute("hidden", "");
  HELP?.removeAttribute("hidden");
  if (DIALOG) DIALOG.setAttribute("aria-labelledby", "help-title");
  if (HELP_MESSAGE) HELP_MESSAGE.value = message;
  setStatus(STATUS, "");
  window.requestAnimationFrame(() => {
    const first = HELP_CONTACTS?.querySelector("a, button");
    first?.focus();
  });
}

function renderContacts() {
  if (!HELP_CONTACTS) {
    return;
  }
  HELP_CONTACTS.replaceChildren();
  if (contacts.length === 0) {
    HELP_CONTACTS.append(
      el(
        "div",
        { class: "empty-state" },
        el("span", { class: "empty-icon" }, icon("shield")),
        el("h2", { text: "Add an emergency contact first." }),
        el("p", { class: "small", text: "CURA needs a number to prepare a message." }),
        el(
          "button",
          {
            class: "btn btn-primary",
            type: "button",
            onclick: () => {
              closeDialog(DIALOG);
              document.dispatchEvent(new CustomEvent("cura:navigate", { detail: { view: "settings" } }));
            }
          },
          "Open Settings"
        )
      )
    );
    return;
  }
  contacts.forEach((contact, index) => {
    HELP_CONTACTS.append(
      el(
        "a",
        {
          class: "help-contact",
          href: `sms:${contact}?body=${encodeURIComponent(message)}`
        },
        icon("message"),
        `Message contact ${index + 1}`,
        el("span", { text: contact })
      )
    );
  });
}

async function recordCheckin() {
  try {
    await api.checkin(kind);
    document.dispatchEvent(new CustomEvent("cura:refresh"));
    return true;
  } catch (error) {
    if (error.status === 401) {
      closeDialog(DIALOG);
      document.dispatchEvent(new CustomEvent("cura:session-expired"));
      return false;
    }
    setStatus(
      STATUS,
      "The check-in could not be saved. You can still use the help options below.",
      "error"
    );
    return false;
  }
}

async function handleOk() {
  if (OK_BUTTON) OK_BUTTON.disabled = true;
  const saved = await recordCheckin();
  if (OK_BUTTON) OK_BUTTON.disabled = false;
  if (!saved) {
    return;
  }
  closeDialog(DIALOG);
  toast(kind === "sound" ? "Check-in saved. Glad you are safe." : "Check-in saved.");
}

async function handleHelp() {
  if (HELP_BUTTON) HELP_BUTTON.disabled = true;
  contacts = Array.isArray(state.user?.contacts) ? state.user.contacts : [];
  message = helpText();
  renderContacts();
  showHelp();
  await recordCheckin();
  if (HELP_BUTTON) HELP_BUTTON.disabled = false;
}

async function copyMessage() {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(message);
    } else if (HELP_MESSAGE) {
      HELP_MESSAGE.focus();
      HELP_MESSAGE.select();
      document.execCommand("copy");
    }
    setStatus(STATUS, "Message copied. Paste it into a message to your contact.", "ok");
  } catch (error) {
    setStatus(STATUS, "Copy did not work. Select the message and copy it yourself.", "error");
  }
}

export function initCheckin() {
  if (!DIALOG) {
    return;
  }

  OK_BUTTON?.addEventListener("click", handleOk);
  HELP_BUTTON?.addEventListener("click", handleHelp);
  HELP_BACK?.addEventListener("click", resetQuestion);
  COPY_HELP?.addEventListener("click", copyMessage);

  DIALOG.addEventListener("close", () => {
    state.checkinOpen = false;
    resetQuestion();
  });
}

export function openCheckin(nextKind = "routine") {
  if (!DIALOG) {
    return;
  }
  kind = nextKind === "sound" ? "sound" : "routine";
  state.checkinOpen = true;
  resetQuestion();

  if (kind === "sound") {
    if (KICKER) KICKER.textContent = "Sound check-in";
    if (TITLE) TITLE.textContent = "Are you safe?";
    if (BODY) {
      BODY.textContent =
        "We picked up a loud sound. CURA measures the level only and does not record audio. Are you okay?";
    }
    if (OK_LABEL) OK_LABEL.textContent = "I'm safe";
  } else {
    if (KICKER) KICKER.textContent = "CURA check-in";
    if (TITLE) TITLE.textContent = "How are you doing?";
    if (BODY) BODY.textContent = "Take a second to let us know you are okay.";
    if (OK_LABEL) OK_LABEL.textContent = "I'm doing okay";
  }

  openDialog(DIALOG);
  window.requestAnimationFrame(() => {
    OK_BUTTON?.focus();
  });
}
