import { api } from "../api.js";
import {
  clearFieldErrors,
  el,
  formatClock,
  icon,
  setBusy,
  setStatus,
  showFieldError,
  toast
} from "../dom.js";
import { state } from "../state.js";
import { isMonitoring, startMonitoring, stopMonitoring } from "../sound.js";

const emailPattern = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const phonePattern = /^\d{7,15}$/;
const contactPattern = /^\+[1-9]\d{7,14}$/;

function field(id, label, value, { type = "text", hint = "", name = id, autocomplete = "", inputmode = "" } = {}) {
  const hintId = hint ? `${id}-hint` : null;
  const errorId = `${id}-error`;
  const input = el("input", {
    id,
    name,
    type,
    value: value || "",
    autocomplete: autocomplete || null,
    inputmode: inputmode || null,
    "aria-describedby": hintId ? `${hintId} ${errorId}` : errorId
  });
  const wrap = el(
    "div",
    { class: "field" },
    el("label", { for: id, text: label }),
    input,
    hint ? el("p", { class: "field-hint", id: hintId, text: hint }) : null,
    el("p", { class: "field-error", id: errorId, "data-error-for": name })
  );
  return { wrap, input };
}

function contactError(value) {
  if (!value.trim()) return "";
  return contactPattern.test(value.trim()) ? "" : "Start with + and the country code, like +14155550123.";
}

function createValidation() {
  return {
    email: (value) =>
      !value.trim()
        ? ""
        : value.trim().length <= 254 && emailPattern.test(value.trim())
          ? ""
          : "Enter an email with an @ sign.",
    phone: (value) => (!value.trim() ? "" : phonePattern.test(value.trim()) ? "" : "Use digits only, with no spaces."),
    contact1: contactError,
    contact2: contactError
  };
}

export function render(ctx) {
  const user = ctx.state.user;
  const root = el("section", { class: "view" });
  root.append(
    el(
      "div",
      { class: "view-head" },
      el(
        "div",
        {},
        el("p", { class: "eyebrow", text: "Settings" }),
        el("h1", { text: "Your account, your rules." }),
        el("p", { class: "small", text: "Change your contacts, schedule and sound monitoring here." })
      )
    )
  );

  const grid = el("div", { class: "settings-grid" });
  const left = el("div", { class: "settings-stack" });
  const right = el("div", { class: "settings-stack" });

  const accountPanel = el("section", { class: "panel", "aria-labelledby": "account-title" });
  accountPanel.append(
    el("div", { class: "panel-head" }, el("h2", { id: "account-title", text: "Account" }), icon("user")),
    el(
      "div",
      { class: "info-grid" },
      el("div", { class: "info-line" }, icon("user"), el("div", {}, el("span", { text: "Username" }), el("strong", { text: user.name }))),
      el("div", { class: "info-line" }, icon("mail"), el("div", {}, el("span", { text: "Email" }), el("strong", { text: user.email || "Not set" }))),
      el("div", { class: "info-line" }, icon("phone"), el("div", {}, el("span", { text: "Phone" }), el("strong", { text: user.phone || "Not set" })))
    )
  );

  const profilePanel = el("section", { class: "panel", "aria-labelledby": "profile-title" });
  profilePanel.append(
    el("div", { class: "panel-head" }, el("h2", { id: "profile-title", text: "Contact details" }), icon("phone")),
    el("p", {
      class: "small",
      text: "CURA only uses these numbers when you tap I need help. It opens your messaging app with a prepared message."
    })
  );

  const form = el("form", { class: "form", novalidate: true });
  const emailField = field("set-email", "Email", user.email, { type: "email", name: "email", autocomplete: "email" });
  const phoneField = field("set-phone", "Phone", user.phone, { type: "tel", name: "phone", autocomplete: "tel", inputmode: "tel", hint: "Digits only, with no spaces." });
  const contact1Field = field("set-contact1", "Emergency contact 1", user.contacts?.[0], { type: "tel", name: "contact1", inputmode: "tel", hint: "Include + and the country code." });
  const contact2Field = field("set-contact2", "Emergency contact 2", user.contacts?.[1], { type: "tel", name: "contact2", inputmode: "tel", hint: "Optional. A second person to reach." });
  const profileStatus = el("div", { class: "form-status", role: "status", "aria-live": "polite" });
  const saveButton = el("button", { class: "btn btn-primary", type: "submit" }, "Save contact details");

  const contactRow = el("div", { class: "form-row" }, contact1Field.wrap, contact2Field.wrap);
  const detailsRow = el("div", { class: "form-row" }, emailField.wrap, phoneField.wrap);
  form.append(detailsRow, contactRow, profileStatus, saveButton);
  profilePanel.append(form);

  const validate = createValidation();
  const validators = {
    email: () => validate.email(emailField.input.value),
    phone: () => validate.phone(phoneField.input.value),
    contact1: () => validate.contact1(contact1Field.input.value),
    contact2: () => validate.contact2(contact2Field.input.value)
  };
  const inputs = {
    email: emailField.input,
    phone: phoneField.input,
    contact1: contact1Field.input,
    contact2: contact2Field.input
  };

  Object.entries(inputs).forEach(([name, input]) => {
    input.addEventListener("blur", () => {
      const message = validators[name]();
      if (message) {
        showFieldError(form, name, message);
      }
    });
    input.addEventListener("input", () => {
      const error = form.querySelector(`[data-error-for="${name}"]`);
      if (error?.textContent && !validators[name]()) {
        error.textContent = "";
        input.removeAttribute("aria-invalid");
      }
    });
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    clearFieldErrors(form);
    setStatus(profileStatus, "");
    let firstBad = null;
    for (const name of ["email", "phone", "contact1", "contact2"]) {
      const message = validators[name]();
      if (message && !firstBad) {
        firstBad = showFieldError(form, name, message);
      }
    }
    if (firstBad) {
      setStatus(profileStatus, "Check the highlighted fields and try again.", "error");
      firstBad.focus();
      return;
    }

    setBusy(saveButton, true);
    try {
      const data = await api.profile({
        email: emailField.input.value.trim(),
        phone: phoneField.input.value.trim(),
        contact1: contact1Field.input.value.trim(),
        contact2: contact2Field.input.value.trim()
      });
      state.user = data.user;
      setStatus(profileStatus, "Contact details saved.", "ok");
      toast("Contact details saved.");
      document.dispatchEvent(new CustomEvent("cura:user-updated", { detail: { rerender: false } }));
    } catch (error) {
      if (error.status === 401) {
        document.dispatchEvent(new CustomEvent("cura:session-expired"));
        return;
      }
      if (error.field) {
        const input = showFieldError(form, error.field, error.message);
        input?.focus();
        setStatus(profileStatus, "Check the highlighted field.", "error");
      } else {
        setStatus(profileStatus, error.message || "The details could not be saved.", "error");
      }
    } finally {
      setBusy(saveButton, false);
    }
  });

  const schedulePanel = el("section", { class: "panel", "aria-labelledby": "schedule-panel-title" });
  const schedule = user.schedule;
  schedulePanel.append(
    el("div", { class: "panel-head" }, el("h2", { id: "schedule-panel-title", text: "Daily schedule" }), icon("clock")),
    schedule
      ? el(
          "div",
          { class: "schedule-line" },
          el("span", { text: "Awake" }),
          el("strong", { text: formatClock(schedule.wakeup) }),
          el("span", { class: "schedule-sep", text: "to" }),
          el("strong", { text: formatClock(schedule.bedtime) })
        )
      : el("p", { class: "small", text: "No waking window yet. Add one so routine check-ins can start." }),
    el("p", { class: "small", text: "CURA checks in about once an hour inside this window. Overnight hours work." }),
    el("button", { class: "btn btn-quiet", type: "button", onclick: ctx.openSchedule }, icon("calendar"), "Edit schedule")
  );

  const soundPanel = el("section", { class: "panel", "aria-labelledby": "sound-title" });
  soundPanel.append(
    el("div", { class: "panel-head" }, el("h2", { id: "sound-title", text: "Sound monitoring" }), icon("mic"))
  );
  let monitored = isMonitoring();
  const soundButton = el("button", { class: "btn btn-quiet", type: "button", "aria-pressed": String(monitored) });
  const bars = Array.from({ length: 12 }, () => el("span"));
  const meter = el(
    "div",
    { class: "meter", role: "meter", "aria-label": "Microphone level", "aria-valuemin": "0", "aria-valuemax": "100", "aria-valuenow": "0" },
    ...bars
  );
  const meterRow = el("div", { class: "monitor-row" }, meter, el("span", { class: "meter-legend", text: "Live level" }));
  const syncSound = () => {
    monitored = isMonitoring();
    soundButton.setAttribute("aria-pressed", String(monitored));
    soundButton.replaceChildren(
      icon(monitored ? "volume" : "mic"),
      document.createTextNode(monitored ? "Stop sound monitoring" : "Start sound monitoring")
    );
    meterRow.hidden = !monitored;
  };

  soundButton.addEventListener("click", async () => {
    soundButton.disabled = true;
    try {
      if (isMonitoring()) {
        stopMonitoring();
        toast("Sound monitoring stopped.");
      } else {
        const result = await startMonitoring();
        if (!result.ok) {
          toast(result.message || "The microphone could not start.", "error");
          return;
        }
        toast("Sound monitoring is on. Keep this tab open.");
      }
      syncSound();
    } finally {
      soundButton.disabled = false;
    }
  });

  document.addEventListener(
    "cura:level",
    (event) => {
      const level = Math.max(0, Math.min(1, event.detail?.level || 0));
      const lit = Math.round(level * bars.length);
      bars.forEach((bar, index) => {
        bar.classList.toggle("lit", index < lit && index < 9);
        bar.classList.toggle("hot", index < lit && index >= 9);
      });
      meter.setAttribute("aria-valuenow", String(Math.round(level * 100)));
    },
    { signal: ctx.signal }
  );

  soundPanel.append(
    el("p", {
      class: "small",
      text: "CURA measures the room level in this tab. It does not record audio, save clips or read speech. Close the tab and monitoring stops."
    }),
    el("div", { class: "button-row" }, soundButton),
    meterRow,
    el("p", { class: "small", text: "A very loud room opens a sound check-in. Phone microphones vary, so test it once." })
  );

  const appearancePanel = el("section", { class: "panel", "aria-labelledby": "appearance-title" });
  const themeButton = el(
    "button",
    { class: "btn btn-quiet", type: "button", "data-theme-toggle": "", "aria-pressed": "false" },
    icon("moon"),
    "Switch appearance"
  );
  appearancePanel.append(
    el("div", { class: "panel-head" }, el("h2", { id: "appearance-title", text: "Appearance" }), icon("sun")),
    el("p", { class: "small", text: "CURA follows your device at first. Use the switch to choose light or dark for this browser." }),
    el("div", { class: "button-row" }, themeButton)
  );

  const phonePanel = el("section", { class: "panel", "aria-labelledby": "phone-title" });
  phonePanel.append(
    el("div", { class: "panel-head" }, el("h2", { id: "phone-title", text: "CURA on your phone" }), icon("phone")),
    el("p", {
      class: "small",
      text: "Install the Android app to keep CURA one tap away. It opens this same account, schedule and history."
    }),
    el(
      "div",
      { class: "button-row" },
      el("a", { class: "btn btn-primary", href: "/download/cura.apk", download: "" }, icon("arrow-right"), "Download the app")
    ),
    el("p", {
      class: "small",
      text: "Android 8 or newer. On iPhone, open CURA in the browser and add it to your home screen."
    })
  );

  const logoutPanel = el("section", { class: "panel", "aria-labelledby": "logout-title" });
  logoutPanel.append(
    el("div", { class: "panel-head" }, el("h2", { id: "logout-title", text: "Session" }), icon("logout")),
    el("p", { class: "small", text: "Logging out stops sound monitoring and closes this session on the device." }),
    el("div", { class: "danger-zone" }, el("button", { class: "btn btn-danger btn-block", type: "button", "data-logout": "" }, icon("logout"), "Log out"))
  );

  left.append(accountPanel, profilePanel);
  right.append(schedulePanel, soundPanel, appearancePanel, phonePanel, logoutPanel);
  grid.append(left, right);
  root.append(grid);
  syncSound();
  return root;
}
