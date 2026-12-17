import { $, clearFieldErrors, setBusy, setStatus, showFieldError } from "./dom.js";
import { initTheme } from "./theme.js";

const STORAGE_KEY = "cura.waitlist";
const emailPattern = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

// Web3Forms access key for the static site (Cloudflare Worker host).
// Create a free key at https://web3forms.com by entering your email.
const WEB3FORMS_KEY = "";
const WEB3FORMS_URL = "https://api.web3forms.com/submit";

const form = $("#waitlist-form");
const done = $("#waitlist-done");
const emailInput = $("#waitlist-email");
const status = $("#waitlist-status");
const submit = form ? form.querySelector('button[type="submit"]') : null;
const serverLive = document.documentElement.dataset.server === "on";

function emailError(value) {
  const text = (value || "").trim();
  if (!text) {
    return "Enter your email address.";
  }
  if (text.length > 254 || !emailPattern.test(text)) {
    return "Enter an email with an @ sign.";
  }
  return "";
}

function remember(email) {
  try {
    localStorage.setItem(STORAGE_KEY, email);
  } catch (error) {
    // Private mode can block storage. The list still works.
  }
}

function savedEmail() {
  try {
    return localStorage.getItem(STORAGE_KEY) || "";
  } catch (error) {
    return "";
  }
}

function showDone(message) {
  if (!form || !done) {
    return;
  }
  form.hidden = true;
  done.hidden = false;
  const node = done.querySelector("[data-waitlist-message]");
  if (node && message) {
    node.textContent = message;
  }
}

function showForm() {
  if (!form || !done) {
    return;
  }
  done.hidden = true;
  form.hidden = false;
  if (emailInput) {
    emailInput.value = "";
    emailInput.focus();
  }
  setStatus(status, "");
}

async function joinWithServer(email) {
  const response = await fetch("/api/waitlist", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email })
  });
  let data = null;
  try {
    data = await response.json();
  } catch (error) {
    data = null;
  }
  if (!response.ok) {
    const text =
      data && typeof data.error === "string" ? data.error : "The email could not be saved. Try again.";
    if (data && data.field === "email") {
      showFieldError(form, "email", text);
      emailInput.focus();
    }
    setStatus(status, text, "error");
    return false;
  }
  const place = data && Number.isInteger(data.position) ? data.position : 0;
  const text =
    place > 0
      ? `You are number ${place} on the list. We will email you when the next build is ready.`
      : "We will email you when the next build is ready.";
  remember(email);
  showDone(text);
  return true;
}

async function joinWithWeb3Forms(email) {
  if (!WEB3FORMS_KEY) {
    setStatus(status, "The waitlist form is not connected yet. Try again shortly.", "error");
    return false;
  }
  const response = await fetch(WEB3FORMS_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({
      access_key: WEB3FORMS_KEY,
      subject: "New CURA waitlist signup",
      from_name: "CURA waitlist",
      email,
      replyto: email,
      botcheck: ""
    })
  });
  let data = null;
  try {
    data = await response.json();
  } catch (error) {
    data = null;
  }
  if (!response.ok || !data || data.success !== true) {
    const text =
      response.status === 429
        ? "Too many requests. Wait a moment and try again."
        : "The email could not be saved. Try again.";
    setStatus(status, text, "error");
    return false;
  }
  remember(email);
  showDone("You are on the list. We will email you when the next build is ready.");
  return true;
}

async function submitForm(event) {
  event.preventDefault();
  if (!form) {
    return;
  }
  clearFieldErrors(form);
  setStatus(status, "");

  const message = emailError(emailInput.value);
  if (message) {
    showFieldError(form, "email", message);
    setStatus(status, "Check the email address and try again.", "error");
    emailInput.focus();
    return;
  }

  setBusy(submit, true);
  const email = emailInput.value.trim();
  try {
    if (serverLive) {
      await joinWithServer(email);
    } else {
      await joinWithWeb3Forms(email);
    }
  } catch (error) {
    setStatus(status, "CURA could not reach the server. Check your connection and try again.", "error");
  } finally {
    setBusy(submit, false);
  }
}

initTheme();

if (form) {
  form.addEventListener("submit", submitForm);

  emailInput.addEventListener("blur", () => {
    const value = emailInput.value.trim();
    if (value && emailError(value)) {
      showFieldError(form, "email", emailError(value));
    }
  });

  emailInput.addEventListener("input", () => {
    const error = form.querySelector('[data-error-for="email"]');
    if (error && error.textContent && !emailError(emailInput.value)) {
      error.textContent = "";
      emailInput.removeAttribute("aria-invalid");
    }
  });

  done?.querySelector("[data-waitlist-again]")?.addEventListener("click", showForm);

  if (savedEmail()) {
    showDone("You are already on the list. We will email you when the next build is ready.");
  }
}
