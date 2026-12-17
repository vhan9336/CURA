import { api } from "../api.js";
import {
  countLabel,
  displayName,
  el,
  formatClock,
  formatLongDate,
  formatTime,
  icon,
  toast
} from "../dom.js";
import { isMonitoring, startMonitoring, stopMonitoring } from "../sound.js";

const DAY = 1440;
const SVG_NS = "http://www.w3.org/2000/svg";

function svg(tag, attrs = {}) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [key, value] of Object.entries(attrs)) {
    node.setAttribute(key, String(value));
  }
  return node;
}

function minutesOf(value) {
  if (typeof value !== "string" || !/^\d{2}:\d{2}$/.test(value)) {
    return null;
  }
  const [hours, minutes] = value.split(":").map(Number);
  return hours * 60 + minutes;
}

function nowMinutes(date = new Date()) {
  return date.getHours() * 60 + date.getMinutes();
}

function isWithinWindow(date, schedule) {
  const start = minutesOf(schedule?.wakeup);
  const end = minutesOf(schedule?.bedtime);
  if (start === null || end === null || start === end) {
    return false;
  }
  const now = nowMinutes(date);
  return start < end ? now >= start && now <= end : now >= start || now <= end;
}

function formatDuration(minutes) {
  const total = Math.max(0, Math.round(minutes));
  if (total < 60) {
    return `${total} min`;
  }
  const hours = Math.floor(total / 60);
  const rest = total % 60;
  return rest ? `${hours}h ${rest}m` : `${hours}h`;
}

function sameDay(a, b) {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

function greeting() {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

function brandMark() {
  const mark = svg("svg", { viewBox: "0 0 32 32", "aria-hidden": "true" });
  mark.append(svg("use", { href: "#mark" }));
  return el("span", { class: "mini-mark status-mark", "aria-hidden": "true" }, mark);
}

function windowItem(iconName, label, value) {
  return el(
    "div",
    { class: "window-item" },
    el("span", { class: "window-icon" }, icon(iconName)),
    el("div", {}, el("span", { text: label }), el("strong", { text: value }))
  );
}

function statusFor(server, schedule, monitored) {
  const now = new Date();
  const next = server?.nextCheckinAt ? new Date(server.nextCheckinAt) : null;
  const inWindow = schedule ? isWithinWindow(now, schedule) : false;

  if (!schedule) {
    return {
      kicker: "Set your day",
      headline: "Choose your waking hours.",
      copy: "Add a wake-up and bedtime. CURA checks in about once an hour inside that window, and never at night."
    };
  }

  if (server?.prompt) {
    const missed = server.prompt.status === "missed";
    if (server.urgent || missed) {
      return {
        kicker: "Missed check-in",
        headline: "CURA has not heard from you.",
        copy: server.autoAlert
          ? "Your trusted contacts may have been emailed. Answer now to let them know you are okay."
          : "Open the check-in to answer or ask for help. Automatic email alerts are off."
      };
    }
    return {
      kicker: "Check-in ready",
      headline: "A check-in is ready.",
      copy: monitored
        ? "Answer when you can. CURA is also measuring the room level in this tab. Nothing is recorded."
        : "Take a moment to answer. Your reply joins your private record and no one else can read it."
    };
  }

  if (server?.checkinDue) {
    return {
      kicker: "Check-in ready",
      headline: "A check-in is ready.",
      copy: "Take a moment to answer. Your reply joins your private record and no one else can read it."
    };
  }

  if (!inWindow) {
    const opens = formatClock(schedule.wakeup);
    return {
      kicker: "Quiet hours",
      headline: `Quiet hours until ${opens}.`,
      copy: `Your window is ${formatClock(schedule.wakeup)} to ${formatClock(
        schedule.bedtime
      )}. CURA waits until then to ask how you are.`
    };
  }

  if (next && sameDay(next, now)) {
    const minutes = Math.max(1, Math.ceil((next - now) / 60000));
    return {
      kicker: "Next check-in",
      headline: `Next check-in in ${formatDuration(minutes)}.`,
      copy: monitored
        ? "Sound monitoring is on in this tab. CURA is measuring the room level. It never records or uploads audio."
        : "CURA asks about once an hour while you are awake. You can answer now if you want to get ahead."
    };
  }

  return {
    kicker: "Check-in rhythm",
    headline: "Your check-ins are ready.",
    copy: "CURA asks about once an hour while you are awake. Answering keeps your private record up to date."
  };
}

function buildTrack(server, schedule) {
  const start = minutesOf(schedule.wakeup);
  const end = minutesOf(schedule.bedtime);
  const now = nowMinutes();
  const next = server?.nextCheckinAt ? new Date(server.nextCheckinAt) : null;
  const width = 1000;
  const height = 48;
  const top = 7;
  const bar = 34;
  const blocks = start < end ? [[start, end]] : [[start, DAY], [0, end]];
  const x = (minute) => (Math.min(DAY, Math.max(0, minute)) / DAY) * width;

  const track = svg("svg", {
    class: "day-track-viz",
    viewBox: `0 0 ${width} ${height}`,
    preserveAspectRatio: "none",
    role: "img",
    "aria-label": `Waking hours ${formatClock(schedule.wakeup)} to ${formatClock(schedule.bedtime)}. Now ${formatTime(
      new Date()
    )}.`
  });

  track.append(svg("rect", { class: "track-bg", x: 0, y: top, width, height: bar, rx: 8 }));
  blocks.forEach(([from, to]) => {
    track.append(
      svg("rect", {
        class: "track-window",
        x: x(from),
        y: top,
        width: x(to) - x(from),
        height: bar,
        rx: 8
      })
    );
  });
  [0, 250, 500, 750, 1000].forEach((tick) => {
    track.append(svg("line", { class: "track-tick", x1: tick, x2: tick, y1: top, y2: top + bar }));
  });
  track.append(svg("line", { class: "track-now", x1: x(now), x2: x(now), y1: 0, y2: height }));
  if (next && sameDay(next, new Date())) {
    const mark = x(next.getHours() * 60 + next.getMinutes());
    track.append(svg("line", { class: "track-next", x1: mark, x2: mark, y1: 1, y2: height - 1 }));
  }

  const scale = el(
    "div",
    { class: "day-scale", "aria-hidden": "true" },
    ...["12 AM", "6 AM", "12 PM", "6 PM", "12 AM"].map((label) => el("span", { text: label }))
  );

  return el("div", { class: "day-track-wrap" }, track, scale);
}

function todayRows(server) {
  const events = Array.isArray(server?.todayEvents)
    ? [...server.todayEvents].filter((event) => event && event.at)
    : [];
  events.sort((a, b) => new Date(b.at) - new Date(a.at));
  return events;
}

export async function render(ctx) {
  const user = ctx.state.user;
  let server = null;
  let loadError = null;
  try {
    server = await api.state();
  } catch (error) {
    if (error.status === 401) {
      document.dispatchEvent(new CustomEvent("cura:session-expired"));
      return el("div");
    }
    loadError = error;
  }
  if (ctx.signal.aborted) {
    return el("div");
  }

  const schedule = user.schedule;
  const contacts = user.contacts || [];
  const root = el("section", { class: "view" });
  let monitored = isMonitoring();

  root.append(
    el(
      "div",
      { class: "view-head" },
      el(
        "div",
        {},
        el("p", { class: "eyebrow", text: formatLongDate(new Date()) }),
        el("h1", { text: `${greeting()}, ${displayName(user.name)}.` }),
        el("p", {
          class: "small",
          text: "CURA checks in only while this tab is open. Nothing runs in the background."
        })
      )
    )
  );

  if (loadError) {
    root.append(
      el(
        "div",
        { class: "error-state", role: "alert" },
        el("span", { class: "empty-icon" }, icon("alert")),
        el("h2", { text: "Today's status did not load." }),
        el("p", { class: "small", text: loadError.message }),
        el("button", { class: "btn btn-primary", type: "button", onclick: ctx.refresh }, "Try again")
      )
    );
  }

  const grid = el("div", { class: "dash-grid" });

  const status = el("section", { class: "panel panel--status", "aria-labelledby": "status-title" });
  const kickerText = el("span", { class: "status-kicker-text" });
  const statusTitle = el("h2", { id: "status-title", class: "status-kicker" }, brandMark(), kickerText);
  const headline = el("p", { class: "status-headline" });
  const copy = el("p", { class: "status-copy" });
  status.append(
    el("div", { class: "panel-head" }, statusTitle, icon("shield")),
    headline,
    copy
  );

  const windowRow = el("div", { class: "status-window" });
  if (schedule) {
    windowRow.append(
      windowItem("sun", "Wake-up", formatClock(schedule.wakeup)),
      windowItem("moon", "Bedtime", formatClock(schedule.bedtime))
    );
  } else {
    windowRow.append(
      el(
        "div",
        { class: "window-item" },
        el("span", { class: "window-icon" }, icon("calendar")),
        el("div", {}, el("span", { text: "Daily schedule" }), el("strong", { text: "Not set yet" }))
      )
    );
  }
  status.append(windowRow);

  const actions = el("div", { class: "button-row" });
  const checkButton = el("button", { class: "btn btn-light", type: "button" }, "Check in now");
  checkButton.addEventListener("click", () => ctx.openCheckin("routine", { trigger: "manual" }));
  const monitorButton = el(
    "button",
    {
      class: "btn btn-on-dark",
      type: "button",
      "aria-pressed": String(monitored)
    },
    icon(monitored ? "volume" : "mic"),
    monitored ? "Stop sound" : "Turn on sound"
  );
  monitorButton.addEventListener("click", async () => {
    monitorButton.disabled = true;
    try {
      if (isMonitoring()) {
        stopMonitoring();
        toast("Sound monitoring stopped.");
        ctx.refresh();
      } else {
        const result = await startMonitoring();
        if (!result.ok) {
          toast(result.message || "The microphone could not start.", "error");
          return;
        }
        toast("Sound monitoring is on. Keep this tab open.");
        ctx.refresh();
      }
    } finally {
      monitorButton.disabled = false;
    }
  });
  const scheduleButton = el(
    "button",
    { class: "btn btn-on-dark", type: "button" },
    icon("calendar"),
    schedule ? "Edit schedule" : "Set schedule"
  );
  scheduleButton.addEventListener("click", () => ctx.openSchedule());
  actions.append(checkButton, monitorButton, scheduleButton);
  const pausedAt = server?.pausedUntil ? new Date(server.pausedUntil) : null;
  const pausedNow = Boolean(pausedAt && pausedAt > new Date());
  if (schedule && !server?.prompt) {
    const quietButton = el(
      "button",
      { class: "btn btn-on-dark", type: "button" },
      icon("clock"),
      pausedNow ? "Resume check-ins" : "Snooze 30 min"
    );
    quietButton.addEventListener("click", async () => {
      quietButton.disabled = true;
      try {
        const data = await api.pauseSchedule(pausedNow ? "resume" : "snooze", 30);
        if (data.user) ctx.state.user = data.user;
        document.dispatchEvent(new CustomEvent("cura:user-updated", { detail: { rerender: false } }));
        toast(pausedNow ? "Check-ins are back on." : "Next check-in moved 30 minutes.");
        ctx.refresh();
      } catch (error) {
        if (error.status === 401) {
          document.dispatchEvent(new CustomEvent("cura:session-expired"));
          return;
        }
        toast(error.message || "That did not work. Try again.", "error");
      } finally {
        quietButton.disabled = false;
      }
    });
    actions.append(quietButton);
  }
  status.append(actions);

  if (monitored) {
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
    status.append(el("div", { class: "monitor-row" }, meter, el("span", { class: "meter-legend", text: "Live level" })));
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
  }

  status.append(
    el(
      "p",
      { class: "status-note" },
      icon("lock"),
      "Audio is analysed in this tab. CURA never records, saves or uploads it."
    )
  );
  grid.append(status);

  const todayPanel = el("section", { class: "panel panel--side", "aria-labelledby": "today-title" });
  const rows = todayRows(server);
  const todayCount = server?.todayCount ?? 0;
  todayPanel.append(
    el("div", { class: "panel-head" }, el("h2", { id: "today-title", text: "Today" }), icon("calendar")),
    el("p", { class: "metric", text: loadError ? "—" : String(todayCount) }),
    el("p", {
      class: "metric-label",
      text: loadError ? "Count unavailable right now" : countLabel(todayCount, "check-in saved", "check-ins saved")
    })
  );

  if (rows.length) {
    const list = el("div", { class: "today-list" });
    rows.slice(0, 3).forEach((event) => {
      list.append(
        el(
          "div",
          { class: "today-row" },
          el("span", { class: "today-icon" }, icon(eventIcon(event))),
          el("span", { class: "today-time", text: formatTime(new Date(event.at)) }),
          el("span", { class: "today-kind", text: eventTitle(event) })
        )
      );
    });
    todayPanel.append(list);
    if (rows.length > 3) {
      todayPanel.append(el("p", { class: "small today-more", text: `and ${rows.length - 3} more today` }));
    }
  } else if (!loadError) {
    todayPanel.append(el("p", { class: "small today-more", text: "No check-ins yet today." }));
  }

  const historyLink = el("button", { class: "panel-link", type: "button" }, "Open history", icon("arrow-right"));
  historyLink.addEventListener("click", () => ctx.navigate("history"));
  todayPanel.append(historyLink);
  grid.append(todayPanel);

  const contactsPanel = el("section", { class: "panel panel--side", "aria-labelledby": "contacts-title" });
  contactsPanel.append(
    el("div", { class: "panel-head" }, el("h2", { id: "contacts-title", text: "Your people" }), icon("user"))
  );
  if (contacts.length) {
    const list = el("div", { class: "data-list" });
    contacts.forEach((contact) => {
      list.append(
        el(
          "div",
          { class: "contact-row contact-row--person" },
          icon("user"),
          el(
            "span",
            { class: "contact-text" },
            el("strong", { text: contact.name || "Trusted contact" }),
            el("span", { text: contact.phone || contact.email || "" })
          ),
          el("span", {
            class: `contact-badge contact-badge--${contact.status || "local"}`,
            text: contactBadge(contact)
          })
        )
      );
    });
    contactsPanel.append(list);
  } else {
    contactsPanel.append(
      el("p", { class: "small", text: "No trusted contact yet. Add one so CURA can email them or prepare a message." })
    );
  }
  const settingsLink = el(
    "button",
    { class: "panel-link", type: "button" },
    contacts.length ? "Edit contacts" : "Add a contact",
    icon("arrow-right")
  );
  settingsLink.addEventListener("click", () => ctx.navigate("settings"));
  contactsPanel.append(settingsLink);

  const dayPanel = el("section", { class: "panel day-card", "aria-labelledby": "day-title" });
  const dayHead = el(
    "div",
    { class: "panel-head" },
    el(
      "div",
      { class: "panel-head-text" },
      el("h2", { id: "day-title", text: "Your day" }),
      el("p", { class: "small", text: "Routine check-ins stay inside your waking window." })
    ),
    el(
      "span",
      { class: "day-badge" },
      icon("clock"),
      schedule ? `Window ${formatDuration(windowLength(schedule))}` : "Not set"
    )
  );
  dayPanel.append(dayHead);

  if (schedule) {
    const start = formatClock(schedule.wakeup);
    const end = formatClock(schedule.bedtime);
    const inside = isWithinWindow(new Date(), schedule);
    const next = server?.nextCheckinAt ? new Date(server.nextCheckinAt) : null;
    const left = inside ? minutesUntilBed(schedule) : minutesUntilWake(schedule);
    const range = el(
      "div",
      { class: "day-range" },
      el("strong", { text: start }),
      el("span", { class: "schedule-sep", text: "to" }),
      el("strong", { text: end }),
      el("span", {
        class: `day-left${inside ? "" : " is-closed"}`,
        text: inside ? `${formatDuration(left)} left` : `Opens in ${formatDuration(left)}`
      })
    );

    const legend = el("div", { class: "day-legend" });
    legend.append(
      el("span", {}, el("i", { class: "legend-mark legend-mark--window" }), "Waking hours"),
      el("span", {}, el("i", { class: "legend-mark legend-mark--now" }), `Now, ${formatTime(new Date())}`)
    );
    if (next && sameDay(next, new Date())) {
      legend.append(
        el(
          "span",
          {},
          el("i", { class: "legend-mark legend-mark--next" }),
          `Next check-in around ${formatTime(next)}`
        )
      );
    }

    dayPanel.append(range, buildTrack(server, schedule), legend);
  } else {
    dayPanel.append(
      el(
        "div",
        { class: "day-empty-row" },
        el("p", { class: "small", text: "Set a wake-up and bedtime to see your day here." }),
        el("button", { class: "btn btn-primary", type: "button", onclick: ctx.openSchedule }, "Set schedule")
      )
    );
  }

  const dayLink = el("button", { class: "panel-link day-link", type: "button" }, "Review the schedule", icon("arrow-right"));
  dayLink.addEventListener("click", () => ctx.openSchedule());
  dayPanel.append(dayLink);
  grid.append(dayPanel);
  grid.append(contactsPanel);

  const alertPanel = el("section", { class: "panel panel--full alert-panel", "aria-labelledby": "alerts-app-title" });
  const confirmedContacts = contacts.filter((contact) => contact.status === "confirmed" && contact.email).length;
  const log = Array.isArray(user.alertLog) ? user.alertLog : [];
  const lastAlert = log.length ? log[log.length - 1] : null;
  alertPanel.append(
    el("div", { class: "panel-head" }, el("h2", { id: "alerts-app-title", text: "Safety alerts" }), icon("bell")),
    el(
      "div",
      { class: "alert-stats" },
      el(
        "div",
        { class: "alert-stat" },
        el("span", { text: "Automatic alerts" }),
        el("strong", { text: user.autoAlert ? `On · after ${user.graceMinutes || 15} min` : "Off" })
      ),
      el(
        "div",
        { class: "alert-stat" },
        el("span", { text: "Confirmed email contacts" }),
        el("strong", { text: `${confirmedContacts} of ${contacts.length}` })
      ),
      el(
        "div",
        { class: "alert-stat" },
        el("span", { text: "Email delivery" }),
        el("strong", { text: user.emailConfigured ? "Ready" : "Not set up" })
      )
    ),
    el("p", {
      class: "small alert-last",
      text: lastAlert ? `Last alert: ${describeAlert(lastAlert)}` : "No alerts have been sent yet."
    })
  );
  const alertLink = el("button", { class: "panel-link", type: "button" }, "Alert settings", icon("arrow-right"));
  alertLink.addEventListener("click", () => ctx.navigate("settings"));
  alertPanel.append(alertLink);
  grid.append(alertPanel);

  const privacyPanel = el("section", { class: "panel panel--full panel--quiet", "aria-labelledby": "privacy-app-title" });
  privacyPanel.append(
    el(
      "div",
      { class: "quiet-row" },
      el("span", { class: "empty-icon" }, icon("shield")),
      el(
        "div",
        {},
        el("h2", { id: "privacy-app-title", text: "What CURA will not do" }),
        el("p", {
          class: "small",
          text: "It will not call anyone, send emergency services, or listen after the tab closes. Email alerts go only to contacts who confirm. If you are in immediate danger, contact local emergency services. CURA is not a monitored alarm service."
        })
      )
    )
  );
  grid.append(privacyPanel);

  root.append(grid);

  function refreshStatus() {
    monitored = isMonitoring();
    const current = statusFor(server, schedule, monitored);
    kickerText.textContent = current.kicker;
    headline.textContent = current.headline;
    copy.textContent = current.copy;
    monitorButton.setAttribute("aria-pressed", String(monitored));
  }
  refreshStatus();
  const timer = window.setInterval(refreshStatus, 30000);
  ctx.signal.addEventListener("abort", () => window.clearInterval(timer), { once: true });

  return root;
}

function eventTitle(event) {
  if (event.outcome === "help") return "Help";
  if (event.outcome === "missed") return "Missed";
  if (event.trigger === "manual") return "Manual";
  return event.kind === "sound" ? "Sound" : "Routine";
}

function eventIcon(event) {
  if (event.outcome === "help") return "alert";
  if (event.outcome === "missed") return "clock";
  if (event.kind === "sound" || event.trigger === "sound") return "volume";
  return "check-circle";
}

function contactBadge(contact) {
  if (contact.status === "confirmed") return "Email on";
  if (contact.status === "pending") return "Unconfirmed";
  if (contact.status === "declined") return "Declined";
  return contact.email ? "SMS only" : "SMS only";
}

function describeAlert(entry) {
  const types = {
    missed: "Missed check-in email",
    help: "Help email",
    resolved: "All-clear email",
    test: "Test alert",
    invite: "Contact invite"
  };
  const type = types[entry.type] || "Alert";
  const who = entry.contact ? ` for ${entry.contact}` : "";
  let result = "was skipped";
  if (entry.status === "sent") result = "sent";
  else if (entry.status === "failed") result = `failed${entry.detail ? ": " + entry.detail : ""}`;
  else if (entry.detail) result = entry.detail;
  const when = entry.at ? ` at ${formatTime(new Date(entry.at))}` : "";
  return `${type}${who} ${result}${when}.`;
}

function windowLength(schedule) {
  const start = minutesOf(schedule.wakeup);
  const end = minutesOf(schedule.bedtime);
  if (start === null || end === null) {
    return 0;
  }
  return end > start ? end - start : DAY - start + end;
}

function minutesUntilBed(schedule) {
  const end = minutesOf(schedule.bedtime);
  return ((end - nowMinutes()) % DAY + DAY) % DAY;
}

function minutesUntilWake(schedule) {
  const start = minutesOf(schedule.wakeup);
  return ((start - nowMinutes()) % DAY + DAY) % DAY;
}
