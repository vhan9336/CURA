import { api } from "./api.js";
import { $, $$, clearFieldErrors, setBusy, setStatus, showFieldError, toast } from "./dom.js";
import { closeDialog, openDialog } from "./dialogs.js";

const DIALOG = $("#auth-dialog");
const TAB_LOGIN = "login";
const TAB_RECOVER = "recover";
const PANEL_IDS = {
  login: "#panel-login",
  recover: "#panel-recover",
  "recovery-code": "#panel-recovery-code"
};

let onSuccess = () => {};
let codeContinue = null;

const usernamePattern = /^[A-Za-z]{2,32}$/;

function loginFieldError(name, value) {
  if (!String(value || "").trim()) {
    return name === "username" ? "Enter your username." : "Enter your password.";
  }
  return "";
}

function recoverFieldError(name, value) {
  const text = (value || "").trim();
  switch (name) {
    case "username":
      if (!text) return "Enter your username.";
      if (!usernamePattern.test(text)) return "Use 2 to 32 letters. No numbers or spaces.";
      return "";
    case "code":
      if (!text) return "Enter your recovery code.";
      if (text.length < 8) return "Enter the full recovery code, like CURA-XXXX-XXXX-XXXX.";
      return "";
    case "newPassword":
      if (!value) return "Choose a new password.";
      if (value.length < 8) return "Use at least 8 characters.";
      if (value.length > 128) return "Use 128 characters or fewer.";
      return "";
    default:
      return "";
  }
}

function panelNode(name) {
  return $(PANEL_IDS[name] || PANEL_IDS.login);
}

function setPanel(name, focusPanel = false) {
  if (!PANEL_IDS[name]) {
    name = TAB_LOGIN;
  }
  Object.entries(PANEL_IDS).forEach(([key, selector]) => {
    const panel = $(selector);
    if (panel) {
      panel.hidden = key !== name;
    }
  });
  if (DIALOG) {
    const titles = {
      login: "login-title",
      recover: "recover-title",
      "recovery-code": "recovery-code-title"
    };
    DIALOG.setAttribute("aria-labelledby", titles[name] || "login-title");
  }
  [PANEL_IDS.login, PANEL_IDS.recover].forEach((selector) => {
    const panel = $(selector);
    if (panel) {
      clearFieldErrors(panel);
    }
  });
  setStatus($("#login-status"), "");
  setStatus($("#recover-status"), "");
  if (name === "recovery-code") {
    setStatus($("#recovery-code-status"), "");
  }
  if (focusPanel) {
    const panel = panelNode(name);
    const first = panel?.querySelector("input, button");
    if (first) {
      first.focus();
    }
  }
}

function clearPasswordFields() {
  ["#login-password", "#rec-password"].forEach((selector) => {
    const input = $(selector);
    if (input) input.value = "";
  });
  $$("[data-reveal]", DIALOG).forEach((button) => {
    const input = document.getElementById(button.dataset.reveal);
    if (!input) return;
    input.type = "password";
    button.setAttribute("aria-pressed", "false");
    button.setAttribute("aria-label", "Show password");
    const use = button.querySelector("use");
    if (use) use.setAttribute("href", "#i-eye");
  });
}

function showAllErrors(form, problems) {
  let first = null;
  for (const [name, message] of Object.entries(problems)) {
    if (!message) {
      continue;
    }
    const input = showFieldError(form, name, message);
    if (input && !first) {
      first = input;
    }
  }
  return first;
}

function formValues(form) {
  const values = {};
  for (const name of ["username", "password"]) {
    const input = form.elements[name];
    values[name] = input ? input.value : "";
  }
  return values;
}

function showRecoveryCode(code, { title, copy, buttonLabel, onContinue }) {
  const input = $("#recovery-code-value");
  if (input) input.value = code || "";
  const titleNode = $("[data-code-title]", DIALOG);
  if (titleNode) titleNode.textContent = title;
  const copyNode = $("[data-code-copy]", DIALOG);
  if (copyNode) copyNode.textContent = copy;
  const button = $("[data-code-continue]", DIALOG);
  if (button) button.textContent = buttonLabel;
  codeContinue = typeof onContinue === "function" ? onContinue : null;
  setPanel("recovery-code", false);
  setStatus($("#recovery-code-status"), "");
  const copyButton = $("[data-copy-recovery]", DIALOG);
  window.requestAnimationFrame(() => copyButton?.focus());
}

async function copyRecoveryCode() {
  const input = $("#recovery-code-value");
  const status = $("#recovery-code-status");
  if (!input) return;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(input.value);
    } else {
      input.focus();
      input.select();
      document.execCommand("copy");
    }
    setStatus(status, "Recovery code copied. Keep it somewhere safe.", "ok");
  } catch (error) {
    input.focus();
    input.select();
    setStatus(status, "Copy did not work. Select the code and copy it yourself.", "error");
  }
}

async function submitLogin(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const status = $("#login-status");
  const submit = form.querySelector('button[type="submit"]');
  clearFieldErrors(form);
  setStatus(status, "");

  const values = formValues(form);
  const problems = {
    username: loginFieldError("username", values.username),
    password: loginFieldError("password", values.password)
  };
  const firstBad = showAllErrors(form, problems);
  if (firstBad) {
    setStatus(status, "Check the two fields and try again.", "error");
    firstBad.focus();
    return;
  }

  setBusy(submit, true);
  try {
    const data = await api.login(values.username.trim(), values.password);
    clearPasswordFields();
    closeDialog(DIALOG);
    toast(`Signed in as ${data.user.name}.`);
    onSuccess(data.user);
  } catch (error) {
    if (error.field) {
      const input = showFieldError(form, error.field, error.message);
      input?.focus();
      setStatus(status, "Check the highlighted field.", "error");
    } else {
      setStatus(status, error.message || "Login failed. Try again.", "error");
    }
  } finally {
    setBusy(submit, false);
  }
}

async function submitRecover(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const status = $("#recover-status");
  const submit = form.querySelector('button[type="submit"]');
  clearFieldErrors(form);
  setStatus(status, "");
  const username = $("#rec-username")?.value.trim() || "";
  const code = $("#rec-code")?.value.trim() || "";
  const newPassword = $("#rec-password")?.value || "";
  const firstBad = showAllErrors(form, {
    username: recoverFieldError("username", username),
    code: recoverFieldError("code", code),
    newPassword: recoverFieldError("newPassword", newPassword)
  });
  if (firstBad) {
    setStatus(status, "Check the highlighted fields and try again.", "error");
    firstBad.focus();
    return;
  }
  setBusy(submit, true);
  try {
    const data = await api.recover(username, code, newPassword);
    form.reset();
    clearPasswordFields();
    showRecoveryCode(data.recoveryCode, {
      title: "Password changed.",
      copy: "Save this new recovery code. Your old code no longer works. Log in with your new password.",
      buttonLabel: "Go to log in",
      onContinue: () => {
        codeContinue = null;
        setPanel(TAB_LOGIN, true);
        toast("Password changed. Log in with your new password.");
      }
    });
    setStatus($("#recovery-code-status"), data.message || "Password changed. Save your new code.", "ok");
  } catch (error) {
    if (error.field) {
      const input = showFieldError(form, error.field === "newPassword" ? "newPassword" : error.field, error.message);
      input?.focus();
      setStatus(status, "Check the highlighted field.", "error");
    } else {
      setStatus(status, error.message || "The password could not be reset. Try again.", "error");
    }
  } finally {
    setBusy(submit, false);
  }
}

function wireFieldValidation(form, validate) {
  form.querySelectorAll("input[name]").forEach((input) => {
    input.addEventListener("blur", () => {
      const message = validate(input.name, input.value);
      if (message) {
        showFieldError(form, input.name, message);
      } else {
        const error = form.querySelector(`[data-error-for="${input.name}"]`);
        if (error) error.textContent = "";
        input.removeAttribute("aria-invalid");
      }
    });
    input.addEventListener("input", () => {
      const error = form.querySelector(`[data-error-for="${input.name}"]`);
      if (!error || !error.textContent) {
        return;
      }
      if (!validate(input.name, input.value)) {
        error.textContent = "";
        input.removeAttribute("aria-invalid");
      }
    });
  });
}

export function initAuth({ onSuccess: callback }) {
  onSuccess = typeof callback === "function" ? callback : () => {};
  if (!DIALOG) {
    return;
  }

  $$("[data-auth-tab]", DIALOG).forEach((button) => {
    button.addEventListener("click", () => {
      const next = button.dataset.authTab;
      if (next === TAB_LOGIN || next === TAB_RECOVER) {
        setPanel(next, true);
      }
    });
  });

  $$("[data-reveal]", DIALOG).forEach((button) => {
    button.addEventListener("click", () => {
      const input = document.getElementById(button.dataset.reveal);
      if (!input) {
        return;
      }
      const show = input.type === "password";
      input.type = show ? "text" : "password";
      button.setAttribute("aria-pressed", String(show));
      button.setAttribute("aria-label", show ? "Hide password" : "Show password");
      const use = button.querySelector("use");
      if (use) use.setAttribute("href", show ? "#i-eye-off" : "#i-eye");
      input.focus();
    });
  });

  $("[data-copy-recovery]", DIALOG)?.addEventListener("click", copyRecoveryCode);
  $("[data-code-continue]", DIALOG)?.addEventListener("click", () => {
    if (typeof codeContinue === "function") {
      codeContinue();
    }
  });

  const loginForm = $("#login-form");
  const recoverForm = $("#recover-form");
  loginForm?.addEventListener("submit", submitLogin);
  recoverForm?.addEventListener("submit", submitRecover);
  if (loginForm) wireFieldValidation(loginForm, loginFieldError);

  DIALOG.addEventListener("close", () => {
    codeContinue = null;
  });
}

export function openAuth(tab = TAB_LOGIN) {
  if (!DIALOG) {
    return;
  }
  const next = tab === TAB_RECOVER ? TAB_RECOVER : TAB_LOGIN;
  openDialog(DIALOG);
  setPanel(next, true);
}
