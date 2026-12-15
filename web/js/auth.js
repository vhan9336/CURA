import { api } from "./api.js";
import { $, $$, clearFieldErrors, setBusy, setStatus, showFieldError, toast } from "./dom.js";
import { closeDialog, openDialog } from "./dialogs.js";

const DIALOG = $("#auth-dialog");
const TAB_LOGIN = "login";
const TAB_REGISTER = "register";

let onSuccess = () => {};
let activeTab = TAB_LOGIN;

const usernamePattern = /^[A-Za-z]{2,32}$/;
const emailPattern = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const phonePattern = /^\d{7,15}$/;
const contactPattern = /^\+[1-9]\d{7,14}$/;

function registerFieldError(name, value) {
  const text = (value || "").trim();
  switch (name) {
    case "username":
      if (!text) return "Choose a username.";
      if (!usernamePattern.test(text)) return "Use 2 to 32 letters. No numbers or spaces.";
      return "";
    case "password":
      if (!value) return "Choose a password.";
      if (value.length < 8) return "Use at least 8 characters.";
      if (value.length > 128) return "Use 128 characters or fewer.";
      return "";
    case "email":
      if (!text) return "";
      if (text.length > 254 || !emailPattern.test(text)) return "Enter an email with an @ sign.";
      return "";
    case "phone":
      if (!text) return "";
      if (!phonePattern.test(text)) return "Use digits only, with no spaces.";
      return "";
    case "contact1":
    case "contact2":
      if (!text) return "";
      if (!contactPattern.test(text)) return "Start with + and the country code, like +14155550123.";
      return "";
    default:
      return "";
  }
}

function loginFieldError(name, value) {
  if (!String(value || "").trim()) {
    return name === "username" ? "Enter your username." : "Enter your password.";
  }
  return "";
}

function setTab(tab, focusPanel = false) {
  if (tab !== TAB_LOGIN && tab !== TAB_REGISTER) {
    return;
  }
  activeTab = tab;
  const loginTab = $("#tab-login");
  const registerTab = $("#tab-register");
  const loginPanel = $("#panel-login");
  const registerPanel = $("#panel-register");
  if (!loginTab || !registerTab || !loginPanel || !registerPanel) {
    return;
  }
  const loginActive = tab === TAB_LOGIN;
  loginTab.setAttribute("aria-selected", String(loginActive));
  registerTab.setAttribute("aria-selected", String(!loginActive));
  loginTab.tabIndex = loginActive ? 0 : -1;
  registerTab.tabIndex = loginActive ? -1 : 0;
  loginPanel.hidden = !loginActive;
  registerPanel.hidden = loginActive;
  if (DIALOG) {
    DIALOG.setAttribute("aria-labelledby", loginActive ? "login-title" : "register-title");
  }
  clearFieldErrors(loginPanel);
  clearFieldErrors(registerPanel);
  setStatus($("#login-status"), "");
  setStatus($("#register-status"), "");
  if (focusPanel) {
    const panel = loginActive ? loginPanel : registerPanel;
    const first = panel.querySelector("input");
    if (first) {
      window.requestAnimationFrame(() => first.focus());
    }
  }
}

function clearPasswordFields() {
  const loginPassword = $("#login-password");
  const registerPassword = $("#reg-password");
  if (loginPassword) loginPassword.value = "";
  if (registerPassword) registerPassword.value = "";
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
  for (const name of ["username", "password", "email", "phone", "contact1", "contact2"]) {
    const input = form.elements[name];
    values[name] = input ? input.value : "";
  }
  return values;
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
    onSuccess(data.user, { registered: false });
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

async function submitRegister(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const status = $("#register-status");
  const submit = form.querySelector('button[type="submit"]');
  clearFieldErrors(form);
  setStatus(status, "");

  const values = formValues(form);
  const problems = {
    username: registerFieldError("username", values.username),
    password: registerFieldError("password", values.password),
    email: registerFieldError("email", values.email),
    phone: registerFieldError("phone", values.phone),
    contact1: registerFieldError("contact1", values.contact1),
    contact2: registerFieldError("contact2", values.contact2)
  };
  const firstBad = showAllErrors(form, problems);
  if (firstBad) {
    setStatus(status, "Check the highlighted fields and try again.", "error");
    firstBad.focus();
    return;
  }

  setBusy(submit, true);
  try {
    const data = await api.register({
      username: values.username.trim(),
      password: values.password,
      email: values.email.trim(),
      phone: values.phone.trim(),
      contact1: values.contact1.trim(),
      contact2: values.contact2.trim()
    });
    form.reset();
    clearPasswordFields();
    closeDialog(DIALOG);
    toast(`Welcome to CURA, ${data.user.name}.`);
    onSuccess(data.user, { registered: true });
  } catch (error) {
    if (error.field) {
      const input = showFieldError(form, error.field, error.message);
      input?.focus();
      setStatus(status, "Check the highlighted field.", "error");
    } else {
      setStatus(status, error.message || "The account could not be created. Try again.", "error");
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
    button.addEventListener("click", () => setTab(button.dataset.authTab, false));
  });

  const tablist = $(".auth-tabs", DIALOG);
  if (tablist) {
    tablist.addEventListener("keydown", (event) => {
      if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) {
        return;
      }
      event.preventDefault();
      const next = activeTab === TAB_LOGIN ? TAB_REGISTER : TAB_LOGIN;
      const button = $(`[data-auth-tab="${next}"]`, DIALOG);
      button?.focus();
      setTab(next, false);
    });
  }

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

  const loginForm = $("#login-form");
  const registerForm = $("#register-form");
  loginForm?.addEventListener("submit", submitLogin);
  registerForm?.addEventListener("submit", submitRegister);
  if (loginForm) wireFieldValidation(loginForm, loginFieldError);
  if (registerForm) wireFieldValidation(registerForm, registerFieldError);
}

export function openAuth(tab = TAB_LOGIN) {
  if (!DIALOG) {
    return;
  }
  setTab(tab, true);
  openDialog(DIALOG);
  window.requestAnimationFrame(() => {
    const panel = tab === TAB_LOGIN ? $("#panel-login") : $("#panel-register");
    const first = panel?.querySelector("input");
    first?.focus();
  });
}
