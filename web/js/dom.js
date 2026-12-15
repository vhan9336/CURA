const SVG_NS = "http://www.w3.org/2000/svg";

export const $ = (selector, root = document) => root.querySelector(selector);
export const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === null || value === undefined || value === false) {
      continue;
    }
    if (key === "class") {
      node.className = value;
    } else if (key === "text") {
      node.textContent = value;
    } else if (key === "dataset") {
      Object.assign(node.dataset, value);
    } else if (key.startsWith("on") && typeof value === "function") {
      node.addEventListener(key.slice(2).toLowerCase(), value);
    } else {
      node.setAttribute(key, value === true ? "" : String(value));
    }
  }
  for (const child of children.flat()) {
    if (child === null || child === undefined || child === false) {
      continue;
    }
    node.append(child.nodeType ? child : document.createTextNode(String(child)));
  }
  return node;
}

export function icon(name, className = "icon") {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("class", className);
  svg.setAttribute("aria-hidden", "true");
  const use = document.createElementNS(SVG_NS, "use");
  use.setAttribute("href", `#i-${name}`);
  svg.append(use);
  return svg;
}

export function clear(node) {
  while (node.firstChild) {
    node.removeChild(node.firstChild);
  }
}

export function toast(message, tone = "ok") {
  const region = $("#toasts");
  if (!region) {
    return;
  }
  const node = el(
    "div",
    { class: `toast${tone === "error" ? " toast--error" : ""}`, role: "status" },
    icon(tone === "error" ? "alert" : "check-circle"),
    el("span", { text: message })
  );
  region.append(node);
  while (region.children.length > 3) {
    region.firstElementChild?.remove();
  }
  window.setTimeout(() => {
    node.remove();
  }, 5200);
}

export function formatTime(value) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  return new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }).format(date);
}

export function formatClock(value) {
  if (typeof value !== "string" || !/^\d{2}:\d{2}$/.test(value)) {
    return value || "";
  }
  const [hours, minutes] = value.split(":").map(Number);
  const date = new Date();
  date.setHours(hours, minutes, 0, 0);
  return formatTime(date);
}

export function formatLongDate(date) {
  return new Intl.DateTimeFormat(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric"
  }).format(date);
}

export function formatMonthYear(date) {
  return new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric" }).format(date);
}

export function todayKey(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(
    date.getDate()
  ).padStart(2, "0")}`;
}

export function countLabel(count, singular, plural) {
  return `${count} ${count === 1 ? singular : plural}`;
}

export function setStatus(node, message, tone = "ok") {
  if (!node) {
    return;
  }
  node.textContent = message;
  node.classList.remove("is-error", "is-ok");
  if (message) {
    node.classList.add(tone === "error" ? "is-error" : "is-ok");
  }
}

export function clearFieldErrors(form) {
  form.querySelectorAll("[data-error-for]").forEach((node) => {
    node.textContent = "";
  });
  form.querySelectorAll("[aria-invalid]").forEach((input) => {
    input.removeAttribute("aria-invalid");
  });
}

export function showFieldError(form, field, message) {
  const error = form.querySelector(`[data-error-for="${field}"]`);
  const input = form.elements[field];
  if (error) {
    error.textContent = message;
  }
  if (input) {
    input.setAttribute("aria-invalid", "true");
    return input;
  }
  return null;
}

export function setBusy(button, busy) {
  if (!button) {
    return;
  }
  button.disabled = busy;
  button.setAttribute("aria-busy", String(busy));
}

export function displayName(name) {
  return name || "there";
}

export function initials(name) {
  return (name || "C").trim().charAt(0).toUpperCase();
}
