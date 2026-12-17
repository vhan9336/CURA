import { api } from "./api.js";
import { $, $$, clear, el, icon, initials, toast } from "./dom.js";
import { closeAllDialogs, closeDialog, openDialog } from "./dialogs.js";
import { state, setUser } from "./state.js";
import { openCheckin } from "./checkin.js";
import { openSchedule } from "./schedule.js";
import { openWelcome } from "./welcome.js";
import { initSoundMonitor, isMonitoring, stopMonitoring } from "./sound.js";

const LOADERS = {
  overview: () => import("./views/overview.js"),
  history: () => import("./views/history.js"),
  resources: () => import("./views/resources.js"),
  helper: () => import("./views/helper.js"),
  settings: () => import("./views/settings.js")
};

const TITLES = {
  overview: "Overview",
  history: "History",
  resources: "Resources",
  helper: "Helper",
  settings: "Settings"
};

const POLL_MS = 15000;
const DISMISS_MS = 5 * 60 * 1000;

let viewAbort = null;
let pollTimer = null;
let pendingCheckin = null;
let logoutHandler = async () => {};
let menuDialog = null;
let dismissedPrompt = null;
let notifiedKeys = new Set();
let soundCountdownTimer = null;

function routeName() {
  const match = location.hash.match(/^#\/([a-z]+)\/?$/);
  if (!match || !TITLES[match[1]]) {
    return null;
  }
  return match[1];
}

function setNav(name) {
  $$("[data-view]").forEach((button) => {
    if (button.dataset.view === name) {
      button.setAttribute("aria-current", "page");
    } else {
      button.removeAttribute("aria-current");
    }
  });
}

function updateRail() {
  const name = state.user?.name || "Signed in";
  const nameNode = $("[data-rail-name]");
  const avatar = $("[data-avatar]");
  if (nameNode) nameNode.textContent = name;
  if (avatar) avatar.textContent = initials(name);
}

function updateMonitorUi() {
  const chip = $("[data-status-chip]");
  const text = $("[data-status-text]");
  const on = isMonitoring();
  if (chip) {
    chip.classList.toggle("is-on", on);
    chip.setAttribute("aria-label", on ? "Sound monitoring is on" : "Sound monitoring is off");
  }
  if (text) {
    text.textContent = on ? "Sound monitoring on" : "Monitoring off";
  }
}

function playBeep(times = 1) {
  try {
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return;
    const context = new AudioCtor();
    let at = context.currentTime + 0.03;
    for (let index = 0; index < times; index++) {
      const osc = context.createOscillator();
      const gain = context.createGain();
      osc.type = "sine";
      osc.frequency.value = index % 2 ? 660 : 880;
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(0.12, at + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.35);
      osc.connect(gain).connect(context.destination);
      osc.start(at);
      osc.stop(at + 0.4);
      at += 0.5;
    }
    window.setTimeout(() => context.close().catch(() => {}), times * 600 + 500);
  } catch (error) {
    // Audio can be blocked until the user interacts with the page.
  }
}

function maybeNotifyPrompt(prompt, urgent) {
  const key = `${prompt.id}:${urgent ? "urgent" : "due"}`;
  if (notifiedKeys.has(key)) {
    return;
  }
  notifiedKeys.add(key);
  if (document.hidden && "Notification" in window && Notification.permission === "granted") {
    try {
      const note = new Notification(urgent ? "CURA: Are you there?" : "CURA check-in", {
        body: urgent ? "You missed a check-in. Open CURA and answer now." : "It is time for your check-in. Open CURA to answer.",
        tag: `cura-${prompt.id}`
      });
      note.onclick = () => {
        window.focus();
        note.close();
      };
    } catch (error) {
      // The browser refused the notification. The in-app dialog still opens.
    }
  }
  if (urgent) {
    playBeep(3);
  } else if (document.hidden) {
    playBeep(1);
  }
}

function startPolling() {
  stopPolling();
  pollTimer = window.setInterval(pollNow, POLL_MS);
}

function stopPolling() {
  if (pollTimer) {
    window.clearInterval(pollTimer);
    pollTimer = null;
  }
}

function queueCheckin(job) {
  if (!state.user) {
    return;
  }
  if (state.checkinOpen) {
    return;
  }
  if (document.querySelector("dialog[open]")) {
    pendingCheckin = job;
    return;
  }
  openCheckin(job.kind || "routine", {
    prompt: job.prompt || null,
    urgent: Boolean(job.urgent),
    trigger: job.trigger
  });
}

async function pollNow() {
  if (!state.user || document.hidden) {
    return;
  }
  try {
    const data = await api.state();
    if (!data.checkinDue || !data.prompt || state.checkinOpen) {
      return;
    }
    const prompt = data.prompt;
    const urgent = Boolean(data.urgent || prompt.urgent || prompt.status === "missed");
    if (dismissedPrompt && dismissedPrompt.id === prompt.id) {
      if (Date.now() < dismissedPrompt.until) {
        return;
      }
      dismissedPrompt = null;
    }
    maybeNotifyPrompt(prompt, urgent);
    queueCheckin({
      kind: prompt.kind || "routine",
      prompt,
      urgent
    });
  } catch (error) {
    if (error.status === 401) {
      document.dispatchEvent(new CustomEvent("cura:session-expired"));
    }
  }
}

function soundAlertCountdown() {
  if (!state.user || state.checkinOpen) {
    return;
  }
  if (document.querySelector(".sound-countdown")) {
    return;
  }
  let remaining = 5;
  const text = el("span", {
    class: "sound-countdown-text",
    text: `Loud sound detected. Check-in in ${remaining}s.`
  });
  const cancel = el("button", { class: "btn btn-quiet", type: "button" }, "I'm okay, cancel");
  const bar = el(
    "div",
    { class: "sound-countdown", role: "status", "aria-live": "assertive" },
    icon("volume"),
    text,
    cancel
  );
  const close = () => {
    if (soundCountdownTimer) {
      window.clearInterval(soundCountdownTimer);
      soundCountdownTimer = null;
    }
    bar.remove();
  };
  cancel.addEventListener("click", () => {
    close();
    toast("Sound check-in cancelled.");
  });
  soundCountdownTimer = window.setInterval(() => {
    remaining -= 1;
    if (remaining <= 0) {
      close();
      queueCheckin({ kind: "sound", trigger: "sound", urgent: false });
      return;
    }
    text.textContent = `Loud sound detected. Check-in in ${remaining}s.`;
  }, 1000);
  document.body.append(bar);
  playBeep(1);
}

function skeleton() {
  const node = el("div", { class: "skeleton-stack", "aria-hidden": "true" });
  node.append(
    el("div", { class: "skeleton skeleton--title" }),
    el("div", { class: "skeleton skeleton--card" }),
    el("div", { class: "skeleton skeleton--card" })
  );
  return node;
}

function errorView(error) {
  const retry = el(
    "button",
    {
      class: "btn btn-primary",
      type: "button",
      onclick: () => openView(state.view)
    },
    "Try again"
  );
  return el(
    "section",
    { class: "view" },
    el(
      "div",
      { class: "view-head" },
      el("div", {}, el("p", { class: "eyebrow", text: "CURA" }), el("h1", { text: "This screen did not load." }))
    ),
    el(
      "div",
      { class: "error-state", role: "alert" },
      el("span", { class: "empty-icon" }, icon("alert")),
      el("h2", { text: "The CURA server did not answer." }),
      el("p", { class: "small", text: error?.message || "Check your connection and try again." }),
      retry
    )
  );
}

async function openView(name, { focusHead = false } = {}) {
  const view = $("#view");
  if (!view) {
    return;
  }
  const safeName = LOADERS[name] ? name : "overview";
  state.view = safeName;
  setNav(safeName);
  const title = $("[data-view-title]");
  if (title) title.textContent = TITLES[safeName];
  document.title = `CURA — ${TITLES[safeName]}`;

  viewAbort?.abort();
  viewAbort = new AbortController();
  const signal = viewAbort.signal;

  if (view) {
    clear(view);
    view.append(skeleton());
  }

  try {
    const module = await LOADERS[safeName]();
    if (signal.aborted) {
      return;
    }
    const node = await module.render({
      state,
      signal,
      refresh: () => openView(state.view),
      navigate: (target) => navigate(target),
      openCheckin,
      openSchedule,
      logout: (options) => logoutHandler(options)
    });
    if (signal.aborted) {
      return;
    }
    view.replaceChildren(node);
    document.dispatchEvent(new CustomEvent("cura:view-rendered"));
    if (focusHead) {
      const heading = view.querySelector("h1");
      if (heading) {
        heading.setAttribute("tabindex", "-1");
        heading.focus();
      }
    }
  } catch (error) {
    if (signal.aborted) {
      return;
    }
    if (error?.status === 401) {
      document.dispatchEvent(new CustomEvent("cura:session-expired"));
      return;
    }
    view.replaceChildren(errorView(error));
    document.dispatchEvent(new CustomEvent("cura:view-rendered"));
  }
}

function navigate(name) {
  const target = TITLES[name] ? name : "overview";
  if (menuDialog?.open) {
    closeDialog(menuDialog);
  }
  if (location.hash === `#/${target}`) {
    openView(target);
    return;
  }
  location.hash = `#/${target}`;
}

export function initApp({ onLogout }) {
  logoutHandler = typeof onLogout === "function" ? onLogout : async () => {};
  menuDialog = $("#app-menu");
  const slot = $("[data-app-nav-slot]");
  const railNav = $("[data-rail-nav]");
  if (slot && railNav) {
    slot.append(railNav.cloneNode(true));
  }

  initSoundMonitor({ onAlert: soundAlertCountdown });

  document.addEventListener("click", (event) => {
    const viewButton = event.target.closest("[data-view]");
    if (viewButton) {
      event.preventDefault();
      navigate(viewButton.dataset.view);
      return;
    }
    const logout = event.target.closest("[data-logout]");
    if (logout) {
      event.preventDefault();
      logoutHandler();
      return;
    }
    if (event.target.closest("[data-open-app-menu]")) {
      event.preventDefault();
      openDialog(menuDialog);
    }
  });

  window.addEventListener("hashchange", () => {
    if (!document.body.classList.contains("app-mode")) {
      return;
    }
    openView(routeName() || "overview");
  });

  document.addEventListener("cura:refresh", () => {
    if (state.user) {
      openView(state.view);
    }
  });

  document.addEventListener("cura:navigate", (event) => {
    const target = event.detail?.view;
    if (target) {
      closeAllDialogs();
      navigate(target);
    }
  });

  document.addEventListener("cura:user-updated", (event) => {
    updateRail();
    updateMonitorUi();
    if (event.detail?.rerender) {
      openView(state.view);
    }
  });

  document.addEventListener("cura:monitor-changed", updateMonitorUi);

  document.addEventListener("cura:checkin-dismissed", (event) => {
    const promptId = event.detail?.promptId;
    if (promptId) {
      dismissedPrompt = { id: promptId, until: Date.now() + DISMISS_MS };
    }
  });

  document.addEventListener("cura:session-expired", () => {
    logoutHandler({ expired: true });
  });

  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && state.user) {
      pollNow();
    }
  });

  document.addEventListener(
    "close",
    () => {
      if (!pendingCheckin || state.checkinOpen) {
        return;
      }
      if (document.querySelector("dialog[open]")) {
        return;
      }
      const job = pendingCheckin;
      pendingCheckin = null;
      window.setTimeout(() => {
        if (state.user && !state.checkinOpen) {
          queueCheckin(job);
        }
      }, 240);
    },
    true
  );
}

export function showApp(user) {
  setUser(user);
  document.documentElement.classList.remove("app-hint");
  document.body.classList.add("app-mode");
  const root = $("#app-root");
  if (root) root.hidden = false;
  updateRail();
  updateMonitorUi();
  window.scrollTo(0, 0);
  const initial = routeName() || "overview";
  if (!routeName()) {
    history.replaceState(null, "", "#/overview");
  }
  openView(initial, { focusHead: true });
  startPolling();
  window.setTimeout(pollNow, 800);
  if (!user.introShown) {
    window.setTimeout(() => {
      if (document.body.classList.contains("app-mode") && state.user) {
        openWelcome();
      }
    }, 420);
  }
}

export function hideApp() {
  stopPolling();
  stopMonitoring();
  pendingCheckin = null;
  dismissedPrompt = null;
  notifiedKeys = new Set();
  if (soundCountdownTimer) {
    window.clearInterval(soundCountdownTimer);
    soundCountdownTimer = null;
  }
  document.querySelector(".sound-countdown")?.remove();
  setUser(null);
  document.body.classList.remove("app-mode");
  document.documentElement.classList.remove("app-hint");
  closeAllDialogs();
  const root = $("#app-root");
  if (root) root.hidden = true;
  const view = $("#view");
  if (view) clear(view);
  document.title = "CURA — A quiet safety net for living alone";
  history.replaceState(null, "", location.pathname + location.search);
  updateMonitorUi();
  window.scrollTo(0, 0);
}
