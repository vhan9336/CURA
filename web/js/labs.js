import { $, $$ } from "./dom.js";

const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

function minutesToLabel(minutes) {
  const hours = Math.floor(minutes / 60) % 24;
  const mins = minutes % 60;
  return `${String(hours).padStart(2, "0")}:${String(mins).padStart(2, "0")}`;
}

function initDayWidget() {
  const root = $("[data-day-widget]");
  if (!root) {
    return;
  }
  const wake = root.querySelector("[data-wake]");
  const bed = root.querySelector("[data-bed]");
  const wakeOut = root.querySelector("[data-wake-out]");
  const bedOut = root.querySelector("[data-bed-out]");
  const countOut = root.querySelector("[data-day-count]");
  const rangeOut = root.querySelector("[data-day-range]");
  const ticks = root.querySelector("[data-day-ticks]");
  if (!wake || !bed || !wakeOut || !bedOut) {
    return;
  }
  const DAY_START = 5 * 60;
  const DAY_END = 24 * 60;
  const SPAN = DAY_END - DAY_START;
  const toPercent = (minutes) => ((minutes - DAY_START) / SPAN) * 100;

  const render = () => {
    const wakeMinutes = Math.round(Number(wake.value) * 60);
    const bedMinutes = Math.round(Number(bed.value) * 60);
    wakeOut.textContent = minutesToLabel(wakeMinutes);
    bedOut.textContent = minutesToLabel(bedMinutes);
    if (rangeOut) {
      rangeOut.textContent = `${minutesToLabel(wakeMinutes)} — ${minutesToLabel(bedMinutes)}`;
    }
    root.style.setProperty("--day-start", `${toPercent(wakeMinutes).toFixed(2)}%`);
    root.style.setProperty("--day-end", `${toPercent(bedMinutes).toFixed(2)}%`);
    const hours = (bedMinutes - wakeMinutes) / 60;
    if (countOut) {
      const count = Math.max(1, Math.round(hours));
      countOut.textContent = `about ${count} check-in${count === 1 ? "" : "s"} in this window`;
    }
    if (ticks) {
      const first = Math.ceil(wakeMinutes / 60) * 60;
      ticks.textContent = "";
      for (let t = first; t <= bedMinutes; t += 60) {
        const dot = document.createElement("span");
        dot.style.setProperty("--at", `${toPercent(t).toFixed(2)}%`);
        ticks.append(dot);
      }
    }
  };

  wake.addEventListener("input", render);
  bed.addEventListener("input", render);
  render();
}

function initCalendarWidget() {
  const root = $("[data-calendar-widget]");
  if (!root) {
    return;
  }
  const days = $$(".mc-day", root);
  const title = root.querySelector("[data-day-title]");
  const detail = root.querySelector("[data-day-detail]");
  if (!days.length || !title || !detail) {
    return;
  }

  const select = (button) => {
    days.forEach((day) => {
      const active = day === button;
      day.classList.toggle("is-active", active);
      day.setAttribute("aria-pressed", String(active));
    });
    title.textContent = button.dataset.title || `Day ${button.dataset.day}`;
    detail.textContent = button.dataset.detail || "";
  };

  days.forEach((day) => {
    day.addEventListener("click", () => select(day));
  });
}

function initSoundDemo() {
  const root = $("[data-sound-demo]");
  if (!root) {
    return;
  }
  const button = root.querySelector("[data-sound-play]");
  const bars = $$(".meter-demo span", root);
  const status = root.querySelector("[data-sound-status]");
  if (!button || !bars.length || !status) {
    return;
  }
  const THRESHOLD = 54;
  let frame = 0;
  let stopTimer = 0;
  let active = false;

  const resetBars = () => {
    bars.forEach((bar) => {
      bar.style.removeProperty("--h");
      bar.classList.remove("is-peak");
    });
  };

  const stop = () => {
    active = false;
    cancelAnimationFrame(frame);
    window.clearTimeout(stopTimer);
    button.disabled = false;
    button.textContent = "Play it again";
  };

  const play = () => {
    if (active) {
      return;
    }
    active = true;
    button.disabled = true;
    button.textContent = "Listening…";
    status.innerHTML = "<strong>loud room.</strong> a 5-second countdown starts, then one question.";
    const startedAt = performance.now();

    const tick = (now) => {
      if (!active) {
        return;
      }
      const elapsed = now - startedAt;
      bars.forEach((bar, index) => {
        const envelope = 0.45 + 0.55 * Math.abs(Math.sin(elapsed / 260 + index * 0.3));
        const height = Math.max(10, Math.min(100, (24 + Math.random() * 52) * envelope + (index % 4 === 0 ? 18 : 0)));
        bar.style.setProperty("--h", `${height.toFixed(1)}%`);
        bar.classList.toggle("is-peak", height > THRESHOLD);
      });
      if (elapsed < 2400) {
        frame = requestAnimationFrame(tick);
      } else {
        active = false;
        button.disabled = false;
        button.textContent = "Play it again";
        stopTimer = window.setTimeout(() => {
          resetBars();
          status.innerHTML = "<strong>demo complete.</strong> no alert sent. no audio kept.";
          button.textContent = "Play a loud room";
        }, 2200);
      }
    };

    if (reduceMotion.matches) {
      bars.forEach((bar, index) => {
        const height = index % 3 === 0 ? 86 : 62;
        bar.style.setProperty("--h", `${height}%`);
        bar.classList.toggle("is-peak", height > THRESHOLD);
      });
      window.setTimeout(() => {
        active = false;
        button.disabled = false;
        button.textContent = "Play it again";
      }, 500);
      return;
    }
    frame = requestAnimationFrame(tick);
  };

  button.addEventListener("click", play);
  document.addEventListener("cura:theme", () => {
    if (!active) {
      stop();
      resetBars();
      button.textContent = "Play a loud room";
    }
  });
}

function initChannelWidget() {
  const root = $("[data-channel-widget]");
  if (!root) {
    return;
  }
  const buttons = $$("[data-channel]", root);
  const panels = $$("[data-channel-panel]", root);
  if (!buttons.length || !panels.length) {
    return;
  }
  const select = (name) => {
    buttons.forEach((button) => {
      const active = button.dataset.channel === name;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", String(active));
    });
    panels.forEach((panel) => {
      panel.hidden = panel.dataset.channelPanel !== name;
    });
  };
  buttons.forEach((button) => {
    button.addEventListener("click", () => select(button.dataset.channel));
  });
}

const HELPER_REPLIES = {
  plan: "a 07:00 to 22:00 window with a 60-minute gap gives about 15 check-ins a day. you can change the gap in settings.",
  miss: "if you do not answer, cura waits for your grace period, then emails confirmed contacts when automatic alerts are on. answer okay later and they get an all-clear.",
  lonely: "i'm sorry tonight feels heavy. open resources for free support lines and nearby care, or reach out to someone you trust. if you are in danger, call your local emergency number."
};

function initHelperWidget() {
  const root = $("[data-helper-widget]");
  if (!root) {
    return;
  }
  const user = root.querySelector("[data-helper-user]");
  const reply = root.querySelector("[data-helper-reply]");
  const chips = $$("[data-helper-chip]", root);
  if (!user || !reply || !chips.length) {
    return;
  }
  const update = (chip) => {
    const key = chip.dataset.helperChip;
    const answer = HELPER_REPLIES[key];
    if (!answer) {
      return;
    }
    chips.forEach((item) => item.classList.toggle("is-active", item === chip));
    user.textContent = chip.dataset.question || chip.textContent;
    reply.textContent = answer;
  };
  chips.forEach((chip) => {
    chip.addEventListener("click", () => update(chip));
  });
}

function initPrivacyDemo() {
  const root = $("[data-privacy-demo]");
  if (!root) {
    return;
  }
  const buttons = $$("[data-room]", root);
  const status = root.querySelector("[data-privacy-status]");
  const question = root.querySelector("[data-privacy-question]");
  if (!buttons.length || !status || !question) {
    return;
  }
  const setRoom = (room) => {
    const loud = room === "loud";
    root.classList.toggle("is-loud", loud);
    buttons.forEach((button) => {
      const active = button.dataset.room === room;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", String(active));
    });
    if (loud) {
      question.querySelector("[data-question-title]").textContent = "are you safe?";
      question.querySelector("[data-question-copy]").textContent = "one question. nothing recorded.";
      status.textContent = "loud sound. the level stays on this device. only a question appears.";
    } else {
      question.querySelector("[data-question-title]").textContent = "no question needed";
      question.querySelector("[data-question-copy]").textContent = "the room is quiet.";
      status.textContent = "low level. cura listens for loudness only, and never records audio.";
    }
  };
  buttons.forEach((button) => {
    button.addEventListener("click", () => setRoom(button.dataset.room));
  });
}

function initTilt() {
  if (reduceMotion.matches) {
    return;
  }
  const targets = $$("[data-tilt]");
  targets.forEach((target) => {
    const host = target.parentElement || target;
    const strength = 7;
    let frame = 0;
    let px = 0;
    let py = 0;
    const apply = () => {
      frame = 0;
      target.style.transform = `rotateX(${(-py * strength).toFixed(2)}deg) rotateY(${(px * strength).toFixed(2)}deg)`;
    };
    host.addEventListener(
      "pointermove",
      (event) => {
        if (event.pointerType === "touch") {
          return;
        }
        const rect = host.getBoundingClientRect();
        px = (event.clientX - (rect.left + rect.width / 2)) / (rect.width / 2);
        py = (event.clientY - (rect.top + rect.height / 2)) / (rect.height / 2);
        px = Math.max(-1, Math.min(1, px));
        py = Math.max(-1, Math.min(1, py));
        if (!frame) {
          frame = requestAnimationFrame(apply);
        }
      },
      { passive: true }
    );
    host.addEventListener("pointerleave", () => {
      px = 0;
      py = 0;
      target.style.transform = "";
    });
  });
}

export function initLabs() {
  initDayWidget();
  initCalendarWidget();
  initSoundDemo();
  initChannelWidget();
  initHelperWidget();
  initPrivacyDemo();
  initTilt();
}
