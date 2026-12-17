const KEY = "cura.theme";

function preferredTheme() {
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function savedTheme() {
  try {
    const value = localStorage.getItem(KEY);
    return value === "dark" || value === "light" ? value : null;
  } catch (error) {
    return null;
  }
}

function isDark() {
  return document.documentElement.classList.contains("dark");
}

function syncControls() {
  const dark = isDark();
  const label = dark ? "Switch to light mode" : "Switch to dark mode";
  document.querySelectorAll("[data-theme-toggle]").forEach((button) => {
    button.setAttribute("aria-pressed", String(dark));
    button.setAttribute("aria-label", label);
    button.setAttribute("title", label);
    const use = button.querySelector("use");
    if (use) {
      use.setAttribute("href", dark ? "#i-sun" : "#i-moon");
    }
  });
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    const blackSurface = document.documentElement.hasAttribute("data-surface");
    meta.setAttribute("content", blackSurface ? "#000000" : dark ? "#0F1816" : "#F5F2EA");
  }
}

function apply(theme, persist) {
  const dark = theme === "dark";
  document.documentElement.classList.toggle("dark", dark);
  if (persist) {
    try {
      localStorage.setItem(KEY, dark ? "dark" : "light");
    } catch (error) {
      // Storage is optional.
    }
  }
  syncControls();
  document.dispatchEvent(new CustomEvent("cura:theme", { detail: { dark } }));
}

export function initTheme() {
  const saved = savedTheme();
  if (saved) {
    apply(saved, false);
  } else {
    apply(preferredTheme(), false);
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => {
      if (!savedTheme()) {
        apply(preferredTheme(), false);
      }
    };
    if (typeof media.addEventListener === "function") {
      media.addEventListener("change", onChange);
    } else if (typeof media.addListener === "function") {
      media.addListener(onChange);
    }
  }

  document.addEventListener("click", (event) => {
    const button = event.target.closest("[data-theme-toggle]");
    if (!button) {
      return;
    }
    apply(isDark() ? "light" : "dark", true);
  });

  document.addEventListener("cura:view-rendered", syncControls);
}
