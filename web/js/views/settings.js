import { api } from "../api.js";
import {
  clearFieldErrors,
  el,
  formatClock,
  formatTime,
  icon,
  setBusy,
  setStatus,
  showFieldError,
  toast
} from "../dom.js";
import { state } from "../state.js";
import {
  getSensitivity,
  isMonitoring,
  setSensitivity,
  startMonitoring,
  stopMonitoring
} from "../sound.js";

const emailPattern = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const phonePattern = /^\d{7,15}$/;
const contactPattern = /^\+[1-9]\d{7,14}$/;
const emergencyPattern = /^\+?\d{2,15}$/;
const DAY_NAMES = ["", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function is401(error) {
  if (error && error.status === 401) {
    document.dispatchEvent(new CustomEvent("cura:session-expired"));
    return true;
  }
  return false;
}

function field(id, label, value, { type = "text", hint = "", name = id, autocomplete = "", inputmode = "", placeholder = "" } = {}) {
  const hintId = hint ? `${id}-hint` : null;
  const errorId = `${id}-error`;
  const input = el("input", {
    id,
    name,
    type,
    value: value || "",
    autocomplete: autocomplete || null,
    inputmode: inputmode || null,
    placeholder: placeholder || null,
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

function selectField(id, label, value, options, hint = "") {
  const select = el("select", { id, name: id });
  options.forEach((option) => {
    select.append(el("option", { value: option.value }, option.label));
  });
  select.value = String(value);
  const wrap = el(
    "div",
    { class: "field" },
    el("label", { for: id, text: label }),
    select,
    hint ? el("p", { class: "field-hint", text: hint }) : null
  );
  return { wrap, select };
}

function button(label, iconName, className = "btn btn-quiet", extra = {}) {
  return el("button", { class: className, type: "button", ...extra }, iconName ? icon(iconName) : null, label);
}

function panel(title, iconName, id) {
  const node = el("section", { class: "panel", "aria-labelledby": id });
  node.append(el("div", { class: "panel-head" }, el("h2", { id, text: title }), icon(iconName)));
  return node;
}

function infoLine(iconName, label, value) {
  return el(
    "div",
    { class: "info-line" },
    icon(iconName),
    el("div", {}, el("span", { text: label }), el("strong", { text: value }))
  );
}

function contactError(value) {
  if (!value.trim()) return "";
  return contactPattern.test(value.trim()) ? "" : "Start with + and the country code, like +14155550123.";
}

function contactPill(contact) {
  if (!contact || (!contact.phone && !contact.email)) {
    return el("span", { class: "status-pill status-pill--empty", text: "Empty slot" });
  }
  const labels = {
    confirmed: "Email confirmed",
    pending: "Email not confirmed",
    declined: "Email declined",
    local: "SMS only"
  };
  return el("span", {
    class: `status-pill status-pill--${contact.status || "local"}`,
    text: labels[contact.status] || "SMS only"
  });
}

function intervalLabel(minutes) {
  const value = Number(minutes) || 60;
  if (value === 60) return "Every hour";
  if (value === 120) return "Every 2 hours";
  if (value === 180) return "Every 3 hours";
  return `Every ${value} minutes`;
}

function quietDaysText(days) {
  const clean = Array.isArray(days) ? days.map(Number).filter((day) => day >= 1 && day <= 7) : [];
  if (!clean.length) return "";
  return ` Quiet days: ${clean.map((day) => DAY_NAMES[day]).join(", ")}.`;
}

function activePause(user) {
  const now = Date.now();
  let latest = 0;
  let label = "";
  [["pausedUntil", "Paused"], ["snoozeUntil", "Snoozed"]].forEach(([key, text]) => {
    if (!user?.[key]) return;
    const at = new Date(user[key]).getTime();
    if (Number.isFinite(at) && at > now && at > latest) {
      latest = at;
      label = `${text} until ${formatTime(new Date(at))}`;
    }
  });
  return label;
}

function describeAlertLine(entry) {
  const types = {
    missed: "Missed check-in email",
    help: "Help email",
    resolved: "All-clear email",
    test: "Test alert",
    invite: "Contact invite"
  };
  const type = types[entry.type] || "Alert";
  const who = entry.contact ? ` to ${entry.contact}` : "";
  let result = "skipped";
  if (entry.status === "sent") result = "sent";
  else if (entry.status === "failed") result = `failed${entry.detail ? ": " + entry.detail : ""}`;
  else if (entry.detail) result = entry.detail;
  const when = entry.at ? ` · ${formatTime(new Date(entry.at))}` : "";
  return `${type}${who} ${result}${when}`;
}

async function copyText(text, statusNode, okMessage) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
    } else {
      const helper = el("textarea", { value: text, "aria-hidden": "true", class: "copy-helper" });
      document.body.append(helper);
      helper.select();
      document.execCommand("copy");
      helper.remove();
    }
    if (statusNode) setStatus(statusNode, okMessage, "ok");
    return true;
  } catch (error) {
    if (statusNode) setStatus(statusNode, "Copy did not work. Select the text and copy it yourself.", "error");
    return false;
  }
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
        el("p", {
          class: "small",
          text: "Manage trusted contacts, email alerts, your schedule, sound monitoring and account security here."
        })
      )
    )
  );

  const grid = el("div", { class: "settings-grid" });
  const left = el("div", { class: "settings-stack" });
  const right = el("div", { class: "settings-stack" });
  const contacts = Array.isArray(user.contacts) ? user.contacts : [];

  const refreshAfterChange = () => {
    document.dispatchEvent(new CustomEvent("cura:user-updated", { detail: { rerender: false } }));
    ctx.refresh();
  };

  async function resendInvite(buttonNode, contact) {
    buttonNode.disabled = true;
    try {
      const res = await api.resendInvite(contact.id);
      if (res.user) state.user = res.user;
      const invite = Array.isArray(res.invites) ? res.invites[0] : null;
      if (invite?.ok) {
        toast(`Confirmation email sent to ${invite.email}.`);
      } else {
        toast(invite?.error || "The confirmation email could not be sent.", invite?.ok ? "ok" : "error");
      }
      refreshAfterChange();
    } catch (error) {
      buttonNode.disabled = false;
      if (is401(error)) return;
      toast(error.message || "The email could not be resent.", "error");
    }
  }

  // ----- Account ----------------------------------------------------------

  const accountPanel = el("section", { class: "panel", "aria-labelledby": "account-title" });
  accountPanel.append(
    el("div", { class: "panel-head" }, el("h2", { id: "account-title", text: "Account" }), icon("user")),
    el(
      "div",
      { class: "info-grid" },
      infoLine("user", "Username", user.name),
      infoLine("mail", "Email", user.email || "Not set"),
      infoLine("phone", "Phone", user.phone || "Not set"),
      infoLine("alert", "Emergency number", user.emergencyNumber || "Not set")
    )
  );

  // ----- People: details and trusted contacts -----------------------------

  const peoplePanel = panel("Your people", "user", "people-title");
  peoplePanel.append(
    el("p", {
      class: "small",
      text: "CURA uses these details for alerts and prepared messages. Email alerts go only to contacts who confirm the link CURA emails them."
    })
  );
  const peopleForm = el("form", { class: "form", novalidate: true });
  const emailField = field("set-email", "Your email", user.email, { type: "email", name: "email", autocomplete: "email" });
  const phoneField = field("set-phone", "Your phone", user.phone, {
    type: "tel",
    name: "phone",
    inputmode: "tel",
    autocomplete: "tel",
    hint: "Digits only, with no spaces. Included in alert emails so contacts can call you."
  });
  const emergencyField = field("set-emergency", "Emergency number", user.emergencyNumber, {
    type: "tel",
    name: "emergencyNumber",
    inputmode: "tel",
    hint: "Your local number, like 911, 999, 112 or +14155550123. Shown on the help screen."
  });
  peopleForm.append(el("div", { class: "form-row form-row--three" }, emailField.wrap, phoneField.wrap, emergencyField.wrap));

  const contactFields = [];
  for (let index = 0; index < 2; index++) {
    const contact = contacts[index] || null;
    const nameField = field(`set-contact-name-${index}`, "Name", contact?.name || "", {
      name: `contactName${index}`,
      autocomplete: "name",
      placeholder: `Trusted contact ${index + 1}`
    });
    const contactPhoneField = field(`set-contact-phone-${index}`, "Phone", contact?.phone || "", {
      name: `contactPhone${index}`,
      type: "tel",
      inputmode: "tel",
      autocomplete: "tel",
      hint: "Include + and the country code."
    });
    const contactEmailField = field(`set-contact-email-${index}`, "Email", contact?.email || "", {
      name: `contactEmail${index}`,
      type: "email",
      autocomplete: "email",
      hint: "CURA emails a confirmation link before sending alerts here."
    });
    const tags = el("div", { class: "contact-edit-tags" }, contactPill(contact));
    if (contact?.email && contact.status === "pending" && contact.id) {
      const resend = button("Resend email", null, "btn btn-quiet btn-small");
      resend.addEventListener("click", () => resendInvite(resend, contact));
      tags.append(resend);
    }
    const wrap = el(
      "div",
      { class: "contact-edit" },
      el("div", { class: "contact-edit-head" }, el("strong", { text: `Trusted contact ${index + 1}` }), tags),
      nameField.wrap,
      el("div", { class: "form-row" }, contactPhoneField.wrap, contactEmailField.wrap)
    );
    peopleForm.append(wrap);
    contactFields.push({
      id: contact?.id || "",
      name: nameField,
      phone: contactPhoneField,
      email: contactEmailField
    });
  }

  const peopleStatus = el("div", { class: "form-status", role: "status", "aria-live": "polite" });
  const savePeopleButton = el("button", { class: "btn btn-primary", type: "submit" }, "Save people");
  peopleForm.append(
    el("p", {
      class: "small",
      text: "Phone-only contacts can get your prepared SMS. Email contacts get a confirmation link first, then can receive missed check-in and help alerts."
    }),
    peopleStatus,
    savePeopleButton
  );
  peoplePanel.append(peopleForm);

  const peopleValidators = {
    email: (value) => (!value.trim() ? "" : value.trim().length <= 254 && emailPattern.test(value.trim()) ? "" : "Enter an email with an @ sign."),
    phone: (value) => (!value.trim() ? "" : phonePattern.test(value.trim()) ? "" : "Use digits only, with no spaces."),
    emergencyNumber: (value) => (!value.trim() ? "" : emergencyPattern.test(value.trim()) ? "" : "Use digits only. You can start with +.")
  };
  contactFields.forEach((slot, index) => {
    peopleValidators[`contactName${index}`] = (value) => (value.trim().length > 60 ? "Keep the name under 60 characters." : "");
    peopleValidators[`contactPhone${index}`] = contactError;
    peopleValidators[`contactEmail${index}`] = (value) =>
      !value.trim() ? "" : value.trim().length <= 254 && emailPattern.test(value.trim()) ? "" : "Enter an email with an @ sign.";
  });
  const peopleInputs = { email: emailField.input, phone: phoneField.input, emergencyNumber: emergencyField.input };
  contactFields.forEach((slot, index) => {
    peopleInputs[`contactName${index}`] = slot.name.input;
    peopleInputs[`contactPhone${index}`] = slot.phone.input;
    peopleInputs[`contactEmail${index}`] = slot.email.input;
  });
  Object.entries(peopleInputs).forEach(([name, input]) => {
    input.addEventListener("blur", () => {
      const message = peopleValidators[name](input.value);
      if (message) showFieldError(peopleForm, name, message);
    });
    input.addEventListener("input", () => {
      const error = peopleForm.querySelector(`[data-error-for="${name}"]`);
      if (error?.textContent && !peopleValidators[name](input.value)) {
        error.textContent = "";
        input.removeAttribute("aria-invalid");
      }
    });
  });
  peopleForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    clearFieldErrors(peopleForm);
    setStatus(peopleStatus, "");
    let firstBad = null;
    for (const [name, validate] of Object.entries(peopleValidators)) {
      const message = validate(peopleInputs[name].value);
      if (message && !firstBad) {
        firstBad = showFieldError(peopleForm, name, message);
      }
    }
    if (firstBad) {
      setStatus(peopleStatus, "Check the highlighted fields and try again.", "error");
      firstBad.focus();
      return;
    }
    const outgoing = contactFields
      .map((slot) => ({
        id: slot.id,
        name: slot.name.input.value.trim(),
        phone: slot.phone.input.value.trim(),
        email: slot.email.input.value.trim()
      }))
      .filter((contact) => contact.phone || contact.email);
    setBusy(savePeopleButton, true);
    try {
      const data = await api.profile({
        email: emailField.input.value.trim(),
        phone: phoneField.input.value.trim(),
        emergencyNumber: emergencyField.input.value.trim(),
        contacts: outgoing
      });
      state.user = data.user;
      const invites = Array.isArray(data.invites) ? data.invites : [];
      const sent = invites.filter((invite) => invite.ok);
      const failed = invites.filter((invite) => !invite.ok);
      toast("Contact details saved.");
      if (sent.length) toast(`Confirmation email sent to ${sent.map((invite) => invite.email).join(", ")}.`);
      if (failed.length) {
        toast(`Email to ${failed[0].email || "a contact"} failed: ${failed[0].error || "unknown error"}`, "error");
      }
      refreshAfterChange();
    } catch (error) {
      if (is401(error)) return;
      if (error.field && peopleInputs[error.field]) {
        showFieldError(peopleForm, error.field, error.message);
        peopleInputs[error.field].focus();
        setStatus(peopleStatus, "Check the highlighted field.", "error");
      } else {
        setStatus(peopleStatus, error.message || "The details could not be saved.", "error");
      }
    } finally {
      setBusy(savePeopleButton, false);
    }
  });

  // ----- Security and privacy ---------------------------------------------

  const securityPanel = panel("Security and privacy", "key", "security-title");
  securityPanel.append(
    el("h3", { class: "setting-subhead", text: "Recovery code" }),
    el("p", {
      class: "small",
      text: "If you forget your password, a recovery code is the only way back in. Make a new one here. Your old code stops working."
    })
  );
  const recoveryPwField = field("set-recovery-pw", "Current password", "", {
    type: "password",
    name: "securityPassword",
    autocomplete: "current-password"
  });
  const recoveryStatus = el("div", { class: "form-status", role: "status", "aria-live": "polite" });
  const newRecoveryButton = button("New recovery code", "key");
  const recoveryBox = el("div", { class: "copy-row", hidden: true });
  const recoveryCodeInput = el("input", {
    class: "recovery-code-input",
    type: "text",
    readonly: true,
    value: "",
    "aria-label": "New recovery code"
  });
  const copyRecoveryButton = button("Copy code", null, "btn btn-quiet btn-small");
  copyRecoveryButton.addEventListener("click", () => {
    copyText(recoveryCodeInput.value, recoveryStatus, "Recovery code copied. Save it somewhere safe.");
  });
  recoveryBox.append(recoveryCodeInput, copyRecoveryButton);
  const recoveryRow = el("div", { class: "button-row" }, newRecoveryButton);
  newRecoveryButton.addEventListener("click", async () => {
    const password = recoveryPwField.input.value;
    if (!password) {
      setStatus(recoveryStatus, "Enter your current password first.", "error");
      recoveryPwField.input.focus();
      return;
    }
    setBusy(newRecoveryButton, true);
    setStatus(recoveryStatus, "");
    try {
      const data = await api.newRecoveryCode(password);
      recoveryPwField.input.value = "";
      recoveryCodeInput.value = data.recoveryCode || "";
      recoveryBox.hidden = false;
      setStatus(recoveryStatus, "New recovery code made. Save it now. It is not shown again.", "ok");
    } catch (error) {
      if (is401(error)) return;
      setStatus(recoveryStatus, error.message || "The recovery code could not be made.", "error");
    } finally {
      setBusy(newRecoveryButton, false);
    }
  });
  securityPanel.append(recoveryPwField.wrap, recoveryRow, recoveryBox, recoveryStatus);

  securityPanel.append(el("h3", { class: "setting-subhead", text: "Devices and data" }));
  const revokeButton = button("Sign out other devices", "logout");
  const exportButton = button("Export my data", "download");
  revokeButton.addEventListener("click", async () => {
    setBusy(revokeButton, true);
    try {
      await api.revokeSessions();
      toast("All other devices are signed out.");
    } catch (error) {
      if (is401(error)) return;
      toast(error.message || "That did not work. Try again.", "error");
    } finally {
      setBusy(revokeButton, false);
    }
  });
  exportButton.addEventListener("click", async () => {
    setBusy(exportButton, true);
    try {
      const data = await api.exportAccount();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const stamp = new Date().toISOString().slice(0, 10);
      const link = el("a", { href: url, download: `cura-data-${user.name.toLowerCase()}-${stamp}.json` });
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 2000);
      toast("Your CURA data was exported.");
    } catch (error) {
      if (is401(error)) return;
      toast(error.message || "The export failed. Try again.", "error");
    } finally {
      setBusy(exportButton, false);
    }
  });
  securityPanel.append(el("div", { class: "button-row security-actions" }, revokeButton, exportButton));

  const deleteReveal = button("Delete my account…", "trash", "btn btn-danger");
  const deleteBox = el("div", { class: "danger-box", hidden: true });
  const deletePwField = field("set-delete-pw", "Confirm your password", "", {
    type: "password",
    name: "deletePassword",
    autocomplete: "current-password"
  });
  const deleteStatus = el("div", { class: "form-status", role: "status", "aria-live": "polite" });
  const deleteConfirm = button("Delete account for good", "trash", "btn btn-danger");
  const deleteCancel = button("Cancel", null, "btn btn-quiet");
  deleteBox.append(
    el("p", {
      class: "small",
      text: "This deletes your account, history, trusted contacts and alert log. It cannot be undone."
    }),
    deletePwField.wrap,
    el("div", { class: "button-row" }, deleteConfirm, deleteCancel),
    deleteStatus
  );
  deleteReveal.addEventListener("click", () => {
    deleteBox.hidden = false;
    deleteReveal.hidden = true;
    deletePwField.input.focus();
  });
  deleteCancel.addEventListener("click", () => {
    deleteBox.hidden = true;
    deleteReveal.hidden = false;
    deletePwField.input.value = "";
    setStatus(deleteStatus, "");
  });
  deleteConfirm.addEventListener("click", async () => {
    const password = deletePwField.input.value;
    if (!password) {
      setStatus(deleteStatus, "Enter your password to confirm.", "error");
      deletePwField.input.focus();
      return;
    }
    setBusy(deleteConfirm, true);
    try {
      await api.deleteAccount(password);
      ctx.logout({ deleted: true });
    } catch (error) {
      if (is401(error)) return;
      setStatus(deleteStatus, error.message || "The account could not be deleted. Try again.", "error");
      setBusy(deleteConfirm, false);
    }
  });
  securityPanel.append(el("div", { class: "danger-zone" }, deleteReveal, deleteBox));

  // ----- Alert settings ---------------------------------------------------

  const alertsPanel = panel("Alerts", "bell", "alerts-settings-title");
  const autoToggle = el("input", { type: "checkbox", id: "set-auto-alert", name: "autoAlert" });
  autoToggle.checked = Boolean(user.autoAlert);
  const autoRow = el(
    "label",
    { class: "check-row", for: "set-auto-alert" },
    autoToggle,
    el(
      "span",
      {},
      el("strong", { text: "Email trusted contacts if I miss a check-in" }),
      el("small", {
        text: "CURA follows your schedule on the server, even when the app is closed. If you do not answer in time, confirmed contacts get an email."
      })
    )
  );
  const graceField = selectField(
    "set-grace",
    "Wait before an alert",
    String(user.graceMinutes || 15),
    [5, 10, 15, 20, 30, 45, 60].map((minutes) => ({ value: String(minutes), label: `${minutes} minutes` })),
    "After this delay with no answer, CURA records a missed check-in. When automatic alerts are on, confirmed contacts get an email."
  );
  const confirmed = contacts.filter((contact) => contact.status === "confirmed" && contact.email).length;
  const alertsSummary = el("p", {
    class: "small",
    text: `${confirmed} confirmed email ${confirmed === 1 ? "contact" : "contacts"} · ${
      user.emailConfigured ? "email delivery is ready" : "email delivery is not set up"
    }.`
  });
  alertsPanel.append(autoRow, graceField.wrap, alertsSummary);
  if (!user.emailConfigured) {
    alertsPanel.append(
      el(
        "div",
        { class: "alert-warning" },
        icon("info"),
        el("span", {
          text: "This server cannot send email yet. Set RESEND_API_KEY and CURA_EMAIL_FROM in the server environment. For local tests, set CURA_EMAIL_TRANSPORT=outbox."
        })
      )
    );
  }
  if (confirmed === 0) {
    alertsPanel.append(
      el(
        "div",
        { class: "alert-warning alert-warning--soft" },
        icon("mail"),
        el("span", {
          text: "No email contact is confirmed yet. Save a contact email above, then ask them to open the confirmation link in their inbox."
        })
      )
    );
  }
  const saveAlertsButton = el("button", { class: "btn btn-primary", type: "button" }, "Save alert settings");
  const testAlertButton = button("Send test alert", "send");
  saveAlertsButton.addEventListener("click", async () => {
    setBusy(saveAlertsButton, true);
    try {
      const data = await api.alertSettings(autoToggle.checked, Number(graceField.select.value));
      state.user = data.user;
      toast(data.user.autoAlert ? "Automatic alerts saved. CURA will email confirmed contacts after a missed check-in." : "Automatic alerts are off.");
      refreshAfterChange();
    } catch (error) {
      if (is401(error)) return;
      toast(error.message || "The alert settings could not be saved.", "error");
      setBusy(saveAlertsButton, false);
    }
  });
  testAlertButton.addEventListener("click", async () => {
    setBusy(testAlertButton, true);
    try {
      const data = await api.testAlert();
      if (data.user) state.user = data.user;
      toast(data.message || "Test finished.", data.ok ? "ok" : "error");
      refreshAfterChange();
    } catch (error) {
      if (is401(error)) return;
      toast(error.message || "The test alert could not be sent.", "error");
      setBusy(testAlertButton, false);
    }
  });
  alertsPanel.append(el("div", { class: "button-row" }, saveAlertsButton, testAlertButton));

  const logEntries = Array.isArray(user.alertLog) ? user.alertLog.slice(-6).reverse() : [];
  const logBox = el("div", { class: "alert-log" });
  if (logEntries.length) {
    logEntries.forEach((entry) => {
      const statusClass = entry.status === "failed" ? " alert-log-row--failed" : entry.status === "sent" ? " alert-log-row--sent" : "";
      logBox.append(
        el(
          "div",
          { class: `alert-log-row${statusClass}` },
          icon(entry.status === "sent" ? "check-circle" : entry.status === "failed" ? "alert" : "info"),
          el("span", { text: describeAlertLine(entry) })
        )
      );
    });
  } else {
    logBox.append(el("p", { class: "small", text: "No alerts have been sent yet. Use Send test alert to try it." }));
  }
  alertsPanel.append(el("p", { class: "setting-label-line", text: "Recent alert activity" }), logBox);

  // ----- Schedule ---------------------------------------------------------

  const schedule = user.schedule;
  const schedulePanel = panel("Daily schedule", "clock", "schedule-panel-title");
  if (schedule) {
    schedulePanel.append(
      el(
        "div",
        { class: "schedule-line" },
        el("span", { text: "Awake" }),
        el("strong", { text: formatClock(schedule.wakeup) }),
        el("span", { class: "schedule-sep", text: "to" }),
        el("strong", { text: formatClock(schedule.bedtime) })
      ),
      el("p", {
        class: "small",
        text: `${intervalLabel(schedule.intervalMinutes)}. Time zone: ${schedule.timezone || "local time"}.${quietDaysText(schedule.quietDays)}`
      })
    );
  } else {
    schedulePanel.append(el("p", { class: "small", text: "No waking window yet. Add one so routine check-ins can start." }));
  }
  const pauseLabel = activePause(user);
  if (pauseLabel) {
    schedulePanel.append(el("p", { class: "schedule-paused" }, icon("clock"), pauseLabel));
  }
  const editScheduleButton = button("Edit schedule", "calendar");
  editScheduleButton.addEventListener("click", () => ctx.openSchedule());
  async function runPause(buttonNode, action, minutes, message) {
    setBusy(buttonNode, true);
    try {
      const data = await api.pauseSchedule(action, minutes);
      state.user = data.user;
      toast(message);
      refreshAfterChange();
    } catch (error) {
      if (is401(error)) return;
      toast(error.message || "That did not work. Try again.", "error");
      setBusy(buttonNode, false);
    }
  }
  const scheduleButtons = el("div", { class: "button-row" }, editScheduleButton);
  if (schedule) {
    if (pauseLabel) {
      const resumeButton = button("Resume check-ins", "clock");
      resumeButton.addEventListener("click", () => runPause(resumeButton, "resume", 0, "Check-ins are back on."));
      scheduleButtons.append(resumeButton);
    } else {
      const snoozeButton = button("Snooze 30 min", "clock");
      snoozeButton.addEventListener("click", () => runPause(snoozeButton, "snooze", 30, "Next check-in moved 30 minutes."));
      const pauseButton = button("Pause 2 hours", "clock");
      pauseButton.addEventListener("click", () => runPause(pauseButton, "pause", 120, "Check-ins paused for 2 hours."));
      scheduleButtons.append(snoozeButton, pauseButton);
    }
  }
  schedulePanel.append(scheduleButtons);
  schedulePanel.append(
    el("p", {
      class: "small",
      text: "Snoozing moves the next check-in. Pausing skips prompts until the pause ends. Both stop automatic missed check-in emails for that time."
    })
  );

  // ----- Browser notifications --------------------------------------------

  const notificationsPanel = panel("Browser notifications", "bell", "notifications-title");
  const supported = "Notification" in window;
  const permission = supported ? Notification.permission : "unsupported";
  const permissionLabel =
    permission === "granted"
      ? "Browser notifications are on for this device."
      : permission === "denied"
        ? "Notifications are blocked in your browser settings for this site."
        : permission === "unsupported"
          ? "This browser does not support notifications."
          : "Browser notifications are off.";
  notificationsPanel.append(
    el("p", {
      class: "small",
      text: "CURA can show a browser notification and play a short sound when a check-in is due or overdue while this tab is open. Email alerts run on the server and work even when the tab is closed."
    }),
    el("p", { class: "small", text: permissionLabel })
  );
  const enableNotificationsButton = button(
    permission === "granted" ? "Notifications enabled" : "Enable browser notifications",
    "bell"
  );
  enableNotificationsButton.disabled = !supported || permission === "granted" || permission === "denied";
  enableNotificationsButton.addEventListener("click", async () => {
    if (!("Notification" in window)) return;
    try {
      const result = await Notification.requestPermission();
      if (result === "granted") {
        try {
          new Notification("CURA notifications are on", {
            body: "CURA can now remind you when a check-in is due while this tab is open."
          });
        } catch (error) {
          // Some browsers need a service worker for notifications. The setting still applies.
        }
        toast("Browser notifications are on.");
      } else {
        toast("Browser notifications were not enabled.", "error");
      }
      ctx.refresh();
    } catch (error) {
      toast("The browser did not allow notifications.", "error");
    }
  });
  const testNotificationButton = button("Send test notification", "bell");
  testNotificationButton.disabled = permission !== "granted";
  testNotificationButton.addEventListener("click", () => {
    try {
      new Notification("CURA test notification", {
        body: "This is what a check-in reminder looks like while CURA is open."
      });
      toast("Test notification sent.");
    } catch (error) {
      toast("The browser did not show a notification.", "error");
    }
  });
  notificationsPanel.append(el("div", { class: "button-row" }, enableNotificationsButton, testNotificationButton));

  // ----- Sound monitoring -------------------------------------------------

  const soundPanel = panel("Sound monitoring", "mic", "sound-title");
  soundPanel.append(
    el("p", {
      class: "small",
      text: "CURA measures the room level in this tab. It does not record audio, save clips or read speech. Close the tab and monitoring stops."
    })
  );
  let monitored = isMonitoring();
  const soundButton = el("button", { class: "btn btn-quiet", type: "button", "aria-pressed": String(monitored) });
  const bars = Array.from({ length: 12 }, () => el("span"));
  const meter = el(
    "div",
    {
      class: "meter",
      role: "meter",
      "aria-label": "Microphone level",
      "aria-valuemin": "0",
      "aria-valuemax": "100",
      "aria-valuenow": "0"
    },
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
  const sensitivityField = selectField(
    "set-sensitivity",
    "Sound sensitivity",
    getSensitivity(),
    [
      { value: "low", label: "Low — only very loud sounds" },
      { value: "medium", label: "Medium — balanced" },
      { value: "high", label: "High — quieter sounds (more false alerts)" }
    ],
    "Low needs a louder sound to start a check-in. High reacts sooner, which can raise more false alerts."
  );
  sensitivityField.select.addEventListener("change", () => {
    setSensitivity(sensitivityField.select.value);
    const text = sensitivityField.select.options[sensitivityField.select.selectedIndex]?.text || "medium";
    toast(`Sound sensitivity set to ${text.split("—")[0].trim().toLowerCase()}.`);
  });
  const measureButton = button("Test my room (5 s)", "volume");
  const measureResult = el("p", {
    class: "small",
    text: "Put the device where it usually sits and stay quiet during the test. CURA turns the microphone on for 5 seconds."
  });
  measureButton.addEventListener("click", async () => {
    setBusy(measureButton, true);
    let startedTemporary = false;
    try {
      if (!isMonitoring()) {
        const result = await startMonitoring();
        if (!result.ok) {
          toast(result.message || "The microphone could not start.", "error");
          return;
        }
        startedTemporary = true;
        syncSound();
      }
      measureResult.textContent = "Measuring for 5 seconds…";
      let sum = 0;
      let count = 0;
      let peak = 0;
      const onLevel = (event) => {
        const level = Math.max(0, Math.min(1, event.detail?.level || 0));
        sum += level;
        count += 1;
        peak = Math.max(peak, level);
      };
      document.addEventListener("cura:level", onLevel);
      await new Promise((resolve) => window.setTimeout(resolve, 5000));
      document.removeEventListener("cura:level", onLevel);
      if (startedTemporary) {
        stopMonitoring();
        syncSound();
      }
      const average = count ? sum / count : 0;
      const advice =
        average < 0.12
          ? "This is a quiet room. Medium or High sensitivity should work."
          : average < 0.3
            ? "There is some background noise. Medium sensitivity is a good start."
            : "This room is noisy. Low sensitivity will avoid false alerts.";
      measureResult.textContent = `Average level ${Math.round(average * 100)}%, peak ${Math.round(peak * 100)}%. ${advice}`;
    } finally {
      setBusy(measureButton, false);
    }
  });
  soundPanel.append(
    el("div", { class: "button-row" }, soundButton),
    meterRow,
    sensitivityField.wrap,
    el("div", { class: "button-row" }, measureButton),
    measureResult,
    el("p", {
      class: "small",
      text: "A very loud room starts a 5-second countdown. You can cancel it before a check-in opens. Phone microphones vary, so test it once."
    })
  );
  syncSound();

  // ----- Appearance -------------------------------------------------------

  const appearancePanel = panel("Appearance", "sun", "appearance-title");
  const themeButton = el(
    "button",
    { class: "btn btn-quiet", type: "button", "data-theme-toggle": "", "aria-pressed": "false" },
    icon("moon"),
    "Switch appearance"
  );
  appearancePanel.append(
    el("p", { class: "small", text: "CURA follows your device at first. Use the switch to choose light or dark for this browser." }),
    el("div", { class: "button-row" }, themeButton)
  );

  // ----- Phone ------------------------------------------------------------

  const phonePanel = panel("CURA on your phone", "phone", "phone-title");
  phonePanel.append(
    el("p", {
      class: "small",
      text: "Open CURA in your phone browser and use Add to Home screen to install the web app. Sound monitoring works only while CURA is open on screen. Missed check-in emails are sent by the server, so they still work when the phone is locked."
    })
  );

  // ----- Session ----------------------------------------------------------

  const logoutPanel = panel("Session", "logout", "logout-title");
  logoutPanel.append(
    el("p", {
      class: "small",
      text: "Logging out stops sound monitoring and closes this session on the device."
    }),
    el(
      "div",
      { class: "danger-zone" },
      el("button", { class: "btn btn-danger btn-block", type: "button", "data-logout": "" }, icon("logout"), "Log out")
    )
  );

  left.append(accountPanel, peoplePanel, securityPanel);
  right.append(alertsPanel, schedulePanel, notificationsPanel, soundPanel, appearancePanel, phonePanel, logoutPanel);
  grid.append(left, right);
  root.append(grid);
  return root;
}
