import { api } from "../api.js";
import {
  countLabel,
  el,
  formatLongDate,
  formatMonthYear,
  formatTime,
  icon,
  toast,
  todayKey
} from "../dom.js";

const WEEKDAYS = ["M", "T", "W", "T", "F", "S", "S"];
const DAY_MS = 24 * 60 * 60 * 1000;
const FILTERS = [
  { key: "all", label: "All" },
  { key: "okay", label: "Okay" },
  { key: "help", label: "Help" },
  { key: "missed", label: "Missed" },
  { key: "manual", label: "Manual" }
];

function atNoon(year, month, day) {
  return new Date(year, month, day, 12, 0, 0, 0);
}

function normalize(event) {
  const outcome = ["okay", "help", "missed"].includes(event.outcome) ? event.outcome : "okay";
  const trigger = ["routine", "sound", "manual"].includes(event.trigger) ? event.trigger : "routine";
  const kind = event.kind === "sound" ? "sound" : "routine";
  return { ...event, outcome, trigger, kind, date: new Date(event.at) };
}

function eventTitle(event) {
  if (event.outcome === "help") return "Help requested";
  if (event.outcome === "missed") return "Missed check-in";
  if (event.trigger === "manual") return "Manual check-in";
  if (event.kind === "sound" || event.trigger === "sound") return "Sound check-in";
  return "Routine check-in";
}

function eventIcon(event) {
  if (event.outcome === "help") return "alert";
  if (event.outcome === "missed") return "clock";
  if (event.kind === "sound" || event.trigger === "sound") return "volume";
  return "check-circle";
}

function triggerLabel(event) {
  if (event.trigger === "manual") return "you checked in";
  if (event.trigger === "sound" || event.kind === "sound") return "sound alert";
  return "scheduled check-in";
}

function outcomeLabel(event) {
  if (event.outcome === "help") return "Help tap";
  if (event.outcome === "missed") return "No answer";
  return "I'm okay";
}

function matchesFilter(event, filter) {
  if (filter === "okay") return event.outcome === "okay";
  if (filter === "help") return event.outcome === "help";
  if (filter === "missed") return event.outcome === "missed";
  if (filter === "manual") return event.trigger === "manual";
  return true;
}

function errorView(ctx, error) {
  const retry = el("button", { class: "btn btn-primary", type: "button" }, "Try again");
  retry.addEventListener("click", ctx.refresh);
  return el(
    "section",
    { class: "view" },
    el("div", { class: "view-head" }, el("div", {}, el("p", { class: "eyebrow", text: "History" }), el("h1", { text: "Your check-ins did not load." }))),
    el(
      "div",
      { class: "error-state", role: "alert" },
      el("span", { class: "empty-icon" }, icon("alert")),
      el("h2", { text: "The server did not answer." }),
      el("p", { class: "small", text: error?.message || "Check your connection and try again." }),
      retry
    )
  );
}

function downloadCsv(rows, filename) {
  const header = ["time", "kind", "trigger", "outcome", "note", "location"];
  const lines = [header, ...rows.map((event) => [
    event.at,
    event.kind,
    event.trigger,
    event.outcome,
    event.note || "",
    event.location || ""
  ])];
  const csv = lines
    .map((row) => row.map((cell) => `"${String(cell ?? "").replace(/"/g, '""')}"`).join(","))
    .join("\r\n");
  const blob = new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = el("a", { href: url, download: filename });
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export async function render(ctx) {
  let data;
  try {
    data = await api.history();
  } catch (error) {
    if (error.status === 401) {
      document.dispatchEvent(new CustomEvent("cura:session-expired"));
      return el("div");
    }
    return errorView(ctx, error);
  }
  if (ctx.signal.aborted) {
    return el("div");
  }

  const events = (Array.isArray(data.events) ? data.events : [])
    .map(normalize)
    .filter((event) => !Number.isNaN(event.date.getTime()))
    .sort((a, b) => a.date - b.date);

  let filter = "all";
  let groups = new Map();

  const now = new Date();
  let month = atNoon(now.getFullYear(), now.getMonth(), 1);
  let selected = atNoon(now.getFullYear(), now.getMonth(), now.getDate());

  const root = el("section", { class: "view" });
  const headerActions = el("div", { class: "view-actions" });
  const exportButton = el("button", { class: "btn btn-quiet", type: "button" }, icon("download"), "Export CSV");
  const checkButton = el("button", { class: "btn btn-primary", type: "button" }, icon("check-circle"), "Check in now");
  checkButton.addEventListener("click", () => ctx.openCheckin("routine", { trigger: "manual" }));
  headerActions.append(exportButton, checkButton);

  root.append(
    el(
      "div",
      { class: "view-head" },
      el(
        "div",
        {},
        el("p", { class: "eyebrow", text: "History" }),
        el("h1", { text: "A private record." }),
        el("p", {
          class: "small",
          text: `${countLabel(events.length, "check-in", "check-ins")} saved with your account. Only you can read this page.`
        })
      ),
      headerActions
    )
  );

  // Last seven days summary.
  const cutoff = Date.now() - 7 * DAY_MS;
  const recent = events.filter((event) => event.date.getTime() >= cutoff);
  const recentOkay = recent.filter((event) => event.outcome === "okay").length;
  const recentHelp = recent.filter((event) => event.outcome === "help").length;
  const recentMissed = recent.filter((event) => event.outcome === "missed").length;
  root.append(
    el(
      "div",
      { class: "history-summary", "aria-label": "Last seven days" },
      el("div", { class: "summary-card" }, el("span", { text: "Last 7 days · answered" }), el("strong", { text: String(recentOkay) })),
      el("div", { class: "summary-card summary-card--help" }, el("span", { text: "Help taps" }), el("strong", { text: String(recentHelp) })),
      el("div", { class: "summary-card summary-card--missed" }, el("span", { text: "Missed check-ins" }), el("strong", { text: String(recentMissed) }))
    )
  );

  if (events.length === 0) {
    root.append(
      el(
        "div",
        { class: "empty-banner" },
        el("span", { class: "empty-icon" }, icon("calendar")),
        el(
          "div",
          {},
          el("h2", { text: "No check-ins yet." }),
          el("p", { class: "small", text: "Your first check-in will appear here after you answer one." })
        ),
        el("button", { class: "btn btn-primary", type: "button", onclick: () => ctx.openCheckin("routine", { trigger: "manual" }) }, "Check in now")
      )
    );
  }

  // Filter chips.
  const filterRow = el("div", { class: "filter-row", role: "group", "aria-label": "Filter check-ins" });
  const filterButtons = new Map();
  FILTERS.forEach((item) => {
    const count = events.filter((event) => matchesFilter(event, item.key)).length;
    const button = el(
      "button",
      { class: "filter-chip", type: "button", "aria-pressed": String(item.key === filter) },
      `${item.label} · ${count}`
    );
    button.addEventListener("click", () => {
      filter = item.key;
      filterButtons.forEach((node, key) => node.setAttribute("aria-pressed", String(key === filter)));
      rebuildGroups();
      renderCalendar();
      renderDay();
    });
    filterButtons.set(item.key, button);
    filterRow.append(button);
  });
  root.append(filterRow);

  function filteredEvents() {
    return events.filter((event) => matchesFilter(event, filter));
  }

  function rebuildGroups() {
    groups = new Map();
    filteredEvents().forEach((event) => {
      const key = todayKey(event.date);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(event);
    });
  }
  rebuildGroups();

  exportButton.addEventListener("click", () => {
    downloadCsv(filteredEvents(), `cura-history-${todayKey(new Date())}.csv`);
    toast("History exported as a CSV file.");
  });

  const historyGrid = el("div", { class: "history-grid" });

  const calendarPanel = el("section", { class: "panel calendar-panel", "aria-labelledby": "calendar-title" });
  const monthTitle = el("h2", { class: "calendar-title", id: "calendar-title" });
  const monthSummary = el("p", { class: "small month-summary" });
  const prev = el("button", { class: "icon-btn", type: "button", "aria-label": "Previous month" }, icon("chevron-left"));
  const next = el("button", { class: "icon-btn", type: "button", "aria-label": "Next month" }, icon("chevron-right"));
  const calendarHead = el(
    "div",
    { class: "calendar-head" },
    el("div", { class: "calendar-head-text" }, monthTitle, monthSummary),
    el("div", { class: "calendar-nav" }, prev, next)
  );
  const grid = el("div", { class: "calendar-grid", role: "group", "aria-label": "Check-in calendar" });
  calendarPanel.append(calendarHead, grid);

  const dayPanel = el("section", { class: "panel day-panel", "aria-labelledby": "day-title" });
  const dayTitle = el("h2", { id: "day-title", text: formatLongDate(selected) });
  const dayCount = el("span", { class: "small" });
  const dayEvents = el("div", { class: "day-events" });
  dayPanel.append(
    el("div", { class: "panel-head day-head" }, el("div", {}, dayTitle, dayCount), icon("calendar")),
    dayEvents,
    el(
      "p",
      { class: "day-note" },
      icon("lock"),
      "Saved when you answer or miss a check-in. CURA never records audio or shares this record."
    )
  );

  function renderDay() {
    dayTitle.textContent = formatLongDate(selected);
    const list = groups.get(todayKey(selected)) || [];
    dayCount.textContent = list.length
      ? `${countLabel(list.length, "check-in", "check-ins")} · ${list.filter((event) => event.outcome === "okay").length} okay · ${list.filter((event) => event.outcome === "missed").length} missed`
      : countLabel(0, "check-in", "check-ins");
    dayEvents.replaceChildren();
    if (list.length === 0) {
      dayEvents.append(
        el(
          "div",
          { class: "day-empty" },
          el("span", { class: "empty-icon" }, icon("calendar")),
          el("p", {
            class: "small",
            text: events.length === 0
              ? "No check-ins yet. Take a moment to check in."
              : filter === "all"
                ? "No check-ins recorded for this day."
                : "No check-ins match this filter on this day."
          })
        )
      );
      return;
    }
    list
      .sort((a, b) => a.date - b.date)
      .forEach((event) => {
        const body = el(
          "div",
          { class: "event-body" },
          el("strong", { text: eventTitle(event) }),
          el("span", {
            class: "event-meta",
            text: `${formatTime(event.date)} · ${outcomeLabel(event)} · ${triggerLabel(event)}`
          })
        );
        if (event.note) {
          body.append(el("p", { class: "event-note", text: event.note }));
        }
        if (event.location) {
          body.append(
            el("a", {
              class: "event-location",
              href: event.location,
              target: "_blank",
              rel: "noopener noreferrer",
              text: "Shared location"
            })
          );
        }
        dayEvents.append(
          el(
            "div",
            { class: `event-row event-row--${event.outcome}` },
            el("span", { class: "event-icon" }, icon(eventIcon(event))),
            body
          )
        );
      });
  }

  function renderCalendar() {
    monthTitle.textContent = formatMonthYear(month);
    grid.replaceChildren();
    WEEKDAYS.forEach((day) => grid.append(el("span", { class: "cal-weekday", text: day })));

    const year = month.getFullYear();
    const monthIndex = month.getMonth();
    const offset = (month.getDay() + 6) % 7;
    const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
    let monthEvents = 0;
    const activeDays = new Set();
    for (let day = 1; day <= daysInMonth; day++) {
      const key = todayKey(atNoon(year, monthIndex, day));
      const count = (groups.get(key) || []).length;
      if (count) {
        monthEvents += count;
        activeDays.add(key);
      }
    }
    monthSummary.textContent =
      monthEvents === 0
        ? "No check-ins this month"
        : `${countLabel(monthEvents, "check-in", "check-ins")} on ${countLabel(activeDays.size, "day", "days")}`;

    for (let i = 0; i < offset; i++) {
      grid.append(el("span", { class: "cal-day is-empty", "aria-hidden": "true" }));
    }
    for (let day = 1; day <= daysInMonth; day++) {
      const date = atNoon(year, monthIndex, day);
      const key = todayKey(date);
      const list = groups.get(key) || [];
      const count = list.length;
      const counts = {
        okay: list.filter((event) => event.outcome === "okay").length,
        help: list.filter((event) => event.outcome === "help").length,
        missed: list.filter((event) => event.outcome === "missed").length
      };
      const button = el(
        "button",
        {
          class: [
            "cal-day",
            key === todayKey(now) ? "is-today" : "",
            count ? "has-events" : "",
            counts.help ? "has-help" : "",
            counts.missed ? "has-missed" : "",
            date.getTime() === selected.getTime() ? "is-selected" : ""
          ]
            .filter(Boolean)
            .join(" "),
          type: "button",
          "aria-pressed": String(date.getTime() === selected.getTime()),
          "aria-label": `${formatLongDate(date)}, ${countLabel(count, "check-in", "check-ins")}: ${counts.okay} okay, ${counts.help} help, ${counts.missed} missed`
        },
        String(day)
      );
      button.addEventListener("click", () => {
        selected = date;
        renderCalendar();
        renderDay();
      });
      grid.append(button);
    }
  }

  prev.addEventListener("click", () => {
    month = atNoon(month.getFullYear(), month.getMonth() - 1, 1);
    selected = atNoon(month.getFullYear(), month.getMonth(), 1);
    renderCalendar();
    renderDay();
  });
  next.addEventListener("click", () => {
    month = atNoon(month.getFullYear(), month.getMonth() + 1, 1);
    selected = atNoon(month.getFullYear(), month.getMonth(), 1);
    renderCalendar();
    renderDay();
  });

  renderCalendar();
  renderDay();
  historyGrid.append(calendarPanel, dayPanel);
  root.append(historyGrid);
  return root;
}
