import { api } from "../api.js";
import {
  countLabel,
  el,
  formatLongDate,
  formatMonthYear,
  formatTime,
  icon,
  todayKey
} from "../dom.js";

const WEEKDAYS = ["M", "T", "W", "T", "F", "S", "S"];

function eventLabel(kind) {
  return kind === "sound" ? "Sound check-in" : "Routine check-in";
}

function eventIcon(kind) {
  return kind === "sound" ? "volume" : "check-circle";
}

function atNoon(year, month, day) {
  return new Date(year, month, day, 12, 0, 0, 0);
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
    .map((event) => ({ ...event, date: new Date(event.at) }))
    .filter((event) => !Number.isNaN(event.date.getTime()))
    .sort((a, b) => a.date - b.date);

  const groups = new Map();
  events.forEach((event) => {
    const key = todayKey(event.date);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(event);
  });

  const now = new Date();
  let month = atNoon(now.getFullYear(), now.getMonth(), 1);
  let selected = atNoon(now.getFullYear(), now.getMonth(), now.getDate());

  const root = el("section", { class: "view" });
  const headerActions = el("div", { class: "view-actions" });
  const checkButton = el("button", { class: "btn btn-primary", type: "button" }, icon("check-circle"), "Check in now");
  checkButton.addEventListener("click", () => ctx.openCheckin("routine"));
  headerActions.append(checkButton);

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
          el("p", { class: "small", text: "Your first routine check-in will appear here after you answer it." })
        ),
        el("button", { class: "btn btn-primary", type: "button", onclick: () => ctx.openCheckin("routine") }, "Check in now")
      )
    );
  }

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
      "Saved when you answer. CURA never records audio or shares this record."
    )
  );

  function renderDay() {
    dayTitle.textContent = formatLongDate(selected);
    const list = groups.get(todayKey(selected)) || [];
    dayCount.textContent = countLabel(list.length, "check-in", "check-ins");
    dayEvents.replaceChildren();
    if (list.length === 0) {
      dayEvents.append(
        el(
          "div",
          { class: "day-empty" },
          el("span", { class: "empty-icon" }, icon("calendar")),
          el("p", {
            class: "small",
            text: events.length === 0 ? "No check-ins yet. Take a moment to check in." : "No check-ins recorded for this day."
          })
        )
      );
      return;
    }
    list
      .sort((a, b) => a.date - b.date)
      .forEach((event) => {
        dayEvents.append(
          el(
            "div",
            { class: "event-row" },
            el("span", { class: "event-icon" }, icon(eventIcon(event.kind))),
            el(
              "div",
              { class: "event-body" },
              el("strong", { text: eventLabel(event.kind) }),
              el("span", { text: formatTime(event.date) })
            )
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
      const count = (groups.get(key) || []).length;
      const button = el(
        "button",
        {
          class: [
            "cal-day",
            key === todayKey(now) ? "is-today" : "",
            count ? "has-events" : "",
            date.getTime() === selected.getTime() ? "is-selected" : ""
          ]
            .filter(Boolean)
            .join(" "),
          type: "button",
          "aria-pressed": String(date.getTime() === selected.getTime()),
          "aria-label": `${formatLongDate(date)}, ${countLabel(count, "check-in", "check-ins")}`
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
