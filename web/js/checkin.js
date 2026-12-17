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
const NOTE = $("[data-checkin-question] .note-line");
const OK_LABEL = $("[data-checkin-ok-label]");
const OK_BUTTON = $("[data-checkin-ok]");
const HELP_BUTTON = $("[data-checkin-help]");
const HELP_CONTACTS = $("[data-help-contacts]");
const HELP_MESSAGE = $("[data-help-message]");
const HELP_BACK = $("[data-help-back]");
const COPY_HELP = $("[data-copy-help]");

const LOCATION_TIMEOUT_MS = 3500;

let kind = "routine";
let trigger = "routine";
let prompt = null;
let urgent = false;
let contacts = [];
let message = "";
let location = "";
let answered = false;
let busy = false;

function helpText() {
  const name = state.user?.name || "A CURA user";
  const label = kind === "sound" ? "sound check-in" : trigger === "manual" ? "manual check-in" : "routine check-in";
  let text = `CURA alert: ${name} tapped ‘I need help’ during a ${label}. Please check on them as soon as possible. If there is immediate danger, contact local emergency services.`;
  if (location) {
    text += ` My location: ${location}`;
  }
  return text;
}

function resetQuestion() {
  QUESTION?.removeAttribute("hidden");
  HELP?.setAttribute("hidden", "");
  if (DIALOG) DIALOG.setAttribute("aria-labelledby", "checkin-title");
  setStatus(STATUS, "");
  if (OK_BUTTON) OK_BUTTON.disabled = false;
  if (HELP_BUTTON) HELP_BUTTON.disabled = false;
}

function showHelp() {
  QUESTION?.setAttribute("hidden", "");
  HELP?.removeAttribute("hidden", "");
  if (DIALOG) DIALOG.setAttribute("aria-labelledby", "help-title");
  if (HELP_MESSAGE) HELP_MESSAGE.value = message;
  setStatus(STATUS, "");
  window.requestAnimationFrame(() => {
    const first = HELP_CONTACTS?.querySelector("a, button");
    first?.focus();
  });
}

function statusText(contact) {
  if (contact.status === "confirmed") return "Email alerts on";
  if (contact.status === "pending") return "Email not confirmed yet";
  if (contact.status === "declined") return "Email declined";
  return contact.email ? "SMS only" : "SMS only";
}

function renderContacts() {
  if (!HELP_CONTACTS) {
    return;
  }
  HELP_CONTACTS.replaceChildren();

  const emergencyNumber = state.user?.emergencyNumber || "";
  if (emergencyNumber) {
    HELP_CONTACTS.append(
      el(
        "a",
        { class: "help-contact help-contact--emergency", href: `tel:${emergencyNumber}` },
        icon("alert"),
        "Call emergency number",
        el("span", { text: emergencyNumber })
      )
    );
  }

  if (contacts.length === 0) {
    HELP_CONTACTS.append(
      el(
        "div",
        { class: "empty-state" },
        el("span", { class: "empty-icon" }, icon("shield")),
        el("h2", { text: "Add a trusted contact first." }),
        el(
          "p",
          { class: "small", text: "CURA needs a contact for email alerts and prepared messages. If you are in danger now, call your local emergency number." }
        ),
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
  } else {
    contacts.forEach((contact) => {
      const meta = [contact.phone, contact.email].filter(Boolean).join(" · ");
      const card = el(
        "div",
        { class: "help-contact-card" },
        el(
          "div",
          { class: "help-contact-main" },
          el("span", { class: "help-contact-icon" }, icon("user")),
          el(
            "div",
            { class: "help-contact-text" },
            el("strong", { text: contact.name || "Trusted contact" }),
            el("span", { class: "help-contact-meta", text: meta }),
            el("span", {
              class: `help-contact-status help-contact-status--${contact.status || "local"}`,
              text: statusText(contact)
            })
          )
        )
      );
      if (contact.phone) {
        card.append(
          el(
            "div",
            { class: "help-contact-actions" },
            el(
              "a",
              { class: "help-contact-btn help-contact-btn--call", href: `tel:${contact.phone}` },
              icon("phone"),
              "Call"
            ),
            el(
              "a",
              {
                class: "help-contact-btn",
                href: `sms:${contact.phone}?body=${encodeURIComponent(message)}`
              },
              icon("message"),
              "Message"
            )
          )
        );
      }
      HELP_CONTACTS.append(card);
    });
  }

  if (emergencyNumber) {
    HELP_CONTACTS.append(
      el(
        "p",
        { class: "small help-contact-note", text: "For immediate danger, call your local emergency number. CURA cannot call anyone for you." }
      )
    );
  } else {
    HELP_CONTACTS.append(
      el(
        "p",
        { class: "small help-contact-note" },
        "No emergency number saved. If you are in danger, call your local emergency services. ",
        el(
          "button",
          {
            class: "link-btn",
            type: "button",
            onclick: () => {
              closeDialog(DIALOG);
              document.dispatchEvent(new CustomEvent("cura:navigate", { detail: { view: "settings" } }));
            }
          },
          "Add one in Settings"
        )
      )
    );
  }
}

function getLocation() {
  if (!navigator.geolocation) {
    return Promise.resolve("");
  }
  return new Promise((resolve) => {
    let settled = false;
    const finish = (value) => {
      if (!settled) {
        settled = true;
        window.clearTimeout(timer);
        resolve(value);
      }
    };
    const timer = window.setTimeout(() => finish(""), LOCATION_TIMEOUT_MS);
    try {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          const lat = Number(position.coords.latitude);
          const lon = Number(position.coords.longitude);
          finish(Number.isFinite(lat) && Number.isFinite(lon)
            ? `https://maps.google.com/?q=${lat.toFixed(5)},${lon.toFixed(5)}`
            : "");
        },
        () => finish(""),
        { enableHighAccuracy: false, timeout: LOCATION_TIMEOUT_MS, maximumAge: 60000 }
      );
    } catch (error) {
      finish("");
    }
  });
}

async function submitCheckin(outcome, extra = {}) {
  const payload = { kind, trigger, outcome, ...extra };
  const data = await api.checkin(payload);
  answered = true;
  if (data.user) {
    state.user = data.user;
    document.dispatchEvent(new CustomEvent("cura:user-updated", { detail: { rerender: false } }));
  }
  document.dispatchEvent(new CustomEvent("cura:refresh"));
  return data;
}

function describeHelp(data, hasLocation) {
  const deliveries = Array.isArray(data.deliveries) ? data.deliveries : [];
  const sent = deliveries.filter((item) => item.ok);
  const failed = deliveries.filter((item) => !item.ok);
  const parts = [];
  if (sent.length) {
    const names = sent.map((item) => item.contact).filter(Boolean);
    parts.push(
      names.length
        ? `Email alert sent to ${names.join(", ")}.`
        : `Email alert sent to ${sent.length === 1 ? "1 contact" : sent.length + " contacts"}.`
    );
  }
  if (failed.length) {
    parts.push(
      `${failed.length === 1 ? "One email failed" : failed.length + " emails failed"}${failed[0].error ? ": " + failed[0].error : "."}`
    );
  }
  if (!sent.length && !failed.length) {
    parts.push(
      data.emailConfigured
        ? "No confirmed email contacts were alerted. Use the call or message buttons below."
        : "Email alerts are not set up on this server. Use the call or message buttons below."
    );
  }
  if (hasLocation) {
    parts.push("Your location was added to the message.");
  }
  setStatus(STATUS, parts.join(" "), sent.length && !failed.length ? "ok" : "error");
}

async function handleOk() {
  if (busy) {
    return;
  }
  busy = true;
  if (OK_BUTTON) OK_BUTTON.disabled = true;
  setStatus(STATUS, "");
  try {
    const data = await submitCheckin("okay");
    closeDialog(DIALOG);
    let text = kind === "sound" ? "Check-in saved. Glad you are safe." : "Check-in saved.";
    if (data.resolvedNotified > 0) {
      text +=
        data.resolvedNotified === 1
          ? " Your contact was told you are okay."
          : " Your contacts were told you are okay.";
    }
    toast(text);
  } catch (error) {
    if (error.status === 401) {
      closeDialog(DIALOG);
      document.dispatchEvent(new CustomEvent("cura:session-expired"));
      return;
    }
    setStatus(STATUS, error.message || "The check-in could not be saved. Try again.", "error");
  } finally {
    busy = false;
    if (OK_BUTTON) OK_BUTTON.disabled = false;
  }
}

async function handleHelp() {
  if (busy) {
    return;
  }
  busy = true;
  if (HELP_BUTTON) HELP_BUTTON.disabled = true;
  contacts = Array.isArray(state.user?.contacts) ? state.user.contacts : [];
  location = "";
  message = helpText();
  renderContacts();
  showHelp();
  setStatus(STATUS, "Sending your alert. Getting your location if you allow it…", "ok");

  const place = await getLocation();
  if (place) {
    location = place;
    message = helpText();
    if (HELP_MESSAGE) HELP_MESSAGE.value = message;
    renderContacts();
  }

  let data = null;
  let failure = null;
  try {
    data = await submitCheckin("help", place ? { location: place } : {});
  } catch (error) {
    failure = error;
  }
  busy = false;
  if (HELP_BUTTON) HELP_BUTTON.disabled = false;

  if (failure) {
    if (failure.status === 401) {
      closeDialog(DIALOG);
      document.dispatchEvent(new CustomEvent("cura:session-expired"));
      return;
    }
    setStatus(
      STATUS,
      "The online alert did not go through. Use the call or message buttons below now." +
        (failure.message ? " " + failure.message : ""),
      "error"
    );
    return;
  }
  if (data) {
    describeHelp(data, Boolean(place));
  }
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
  HELP_BACK?.addEventListener("click", () => {
    busy = false;
    if (HELP_BUTTON) HELP_BUTTON.disabled = false;
    resetQuestion();
  });
  COPY_HELP?.addEventListener("click", copyMessage);

  DIALOG.addEventListener("close", () => {
    state.checkinOpen = false;
    const dismissed = !answered && prompt?.id;
    if (dismissed) {
      document.dispatchEvent(
        new CustomEvent("cura:checkin-dismissed", {
          detail: { promptId: prompt.id, urgent }
        })
      );
    }
    prompt = null;
    urgent = false;
    answered = false;
    busy = false;
    location = "";
    resetQuestion();
  });
}

export function openCheckin(nextKind = "routine", options = {}) {
  if (!DIALOG) {
    return;
  }
  kind = nextKind === "sound" ? "sound" : "routine";
  prompt = options.prompt || null;
  urgent = Boolean(options.urgent || prompt?.urgent || prompt?.status === "missed");
  trigger = options.trigger || prompt?.trigger || (kind === "sound" ? "sound" : "manual");
  answered = false;
  busy = false;
  location = "";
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
    if (NOTE) NOTE.textContent = "You can cancel a sound alert in the 5-second countdown. CURA never records audio.";
  } else if (urgent) {
    if (KICKER) KICKER.textContent = "Missed check-in";
    if (TITLE) TITLE.textContent = "Are you there?";
    if (BODY) {
      BODY.textContent =
        "CURA has not heard from you. If automatic alerts are on, your trusted contacts may have been emailed. Tap below to let them know you are okay.";
    }
    if (OK_LABEL) OK_LABEL.textContent = "I'm okay";
    if (NOTE) NOTE.textContent = "If you are in danger, tap I need help below. CURA cannot call anyone for you.";
  } else {
    const name = state.user?.name || "";
    if (KICKER) KICKER.textContent = "CURA check-in";
    if (TITLE) TITLE.textContent = name ? `Hi, ${name}. How are you doing?` : "How are you doing?";
    if (BODY) BODY.textContent = "Take a second to say you are safe.";
    if (OK_LABEL) OK_LABEL.textContent = "I'm okay";
    if (NOTE) NOTE.textContent = "You can close this. CURA asks again soon if you do not answer.";
  }

  openDialog(DIALOG);
  window.requestAnimationFrame(() => {
    OK_BUTTON?.focus();
  });
}
