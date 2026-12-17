import { $, $$ } from "./dom.js";

const TICK_MS = 140;

const PHASES = [
  {
    name: "quiet",
    duration: 3000,
    title: "All quiet",
    copy: "No question needed.",
    status: "Low level. CURA measures loudness only."
  },
  {
    name: "rising",
    duration: 4000,
    title: "Volume is rising",
    copy: "Still below the alert level.",
    status: "Room level rising. Audio stays on this device."
  },
  {
    name: "loud",
    duration: 3200,
    title: "Are you safe?",
    copy: "One question. Nothing recorded.",
    status: "Loud sound. CURA asks one question. No audio is kept."
  },
  {
    name: "alert",
    duration: 4200,
    title: "No reply. Contacts alerted.",
    copy: "CURA emailed Grace and Sam. A text is ready to review.",
    status: "No reply. Alert email sent to two contacts. No audio kept."
  }
];

function barHeight(index, count, phase, progress, time) {
  const center = 0.72 + 0.28 * Math.sin(((index + 0.5) / count) * Math.PI);
  let level;
  let amp;
  if (phase === "quiet") {
    level = 0.2;
    amp = 0.42;
  } else if (phase === "rising") {
    const eased = progress * progress * (3 - 2 * progress);
    level = 0.24 + (0.82 - 0.24) * eased;
    amp = 0.38;
  } else if (phase === "loud") {
    level = 0.86;
    amp = 0.24;
  } else {
    level = 0.78;
    amp = 0.22;
  }
  const wave =
    Math.sin(time * 1.9 + index * 0.95) * 0.55 +
    Math.sin(time * 3.1 + index * 1.7) * 0.28;
  const raw = level * (1 + amp * wave) * center;
  return Math.max(10, Math.min(100, raw * 100));
}

export function initPrivacyDemo() {
  const root = $("[data-privacy-demo]");
  if (!root) {
    return;
  }
  const status = root.querySelector("[data-privacy-status]");
  const question = root.querySelector("[data-privacy-question]");
  const title = question ? question.querySelector("[data-question-title]") : null;
  const copy = question ? question.querySelector("[data-question-copy]") : null;
  const bars = $$(".privacy-wave span", root);
  const iconUse = root.querySelector("[data-privacy-icon]");
  if (!status || !question || !title || !copy || !bars.length) {
    return;
  }

  const total = PHASES.reduce((sum, phase) => sum + phase.duration, 0);
  const alertStart = PHASES.slice(0, 3).reduce((sum, phase) => sum + phase.duration, 0) + 900;
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  let elapsed = reduceMotion.matches ? alertStart : 0;
  let lastPhase = -1;
  let timer = null;
  let running = false;

  const locate = (ms) => {
    let rest = ms % total;
    for (let index = 0; index < PHASES.length; index++) {
      if (rest < PHASES[index].duration) {
        return { index, progress: rest / PHASES[index].duration };
      }
      rest -= PHASES[index].duration;
    }
    return { index: 0, progress: 0 };
  };

  const drawBars = (phase, progress) => {
    const time = elapsed / 1000;
    bars.forEach((bar, index) => {
      const height = barHeight(index, bars.length, phase, progress, time);
      bar.style.setProperty("--h", `${height.toFixed(1)}%`);
    });
  };

  const render = (force = false) => {
    const { index, progress } = locate(elapsed);
    const phase = PHASES[index];
    if (force || index !== lastPhase) {
      lastPhase = index;
      root.dataset.phase = phase.name;
      title.textContent = phase.title;
      copy.textContent = phase.copy;
      status.textContent = phase.status;
      if (iconUse) {
        iconUse.setAttribute("href", phase.name === "alert" ? "#i-mail" : "#i-mic");
      }
      question.classList.remove("is-in");
      if (!reduceMotion.matches) {
        void question.offsetWidth;
        question.classList.add("is-in");
      }
    }
    drawBars(phase.name, progress);
  };

  const stop = () => {
    running = false;
    if (timer) {
      window.clearInterval(timer);
      timer = null;
    }
  };

  const start = () => {
    if (running || reduceMotion.matches) {
      return;
    }
    running = true;
    if (timer) {
      window.clearInterval(timer);
    }
    timer = window.setInterval(() => {
      elapsed = (elapsed + TICK_MS) % total;
      render();
    }, TICK_MS);
  };

  const applyMotionPreference = () => {
    stop();
    if (reduceMotion.matches) {
      elapsed = alertStart;
      lastPhase = -1;
      render(true);
      return;
    }
    elapsed = 0;
    lastPhase = -1;
    render(true);
    start();
  };

  render(true);

  if (!reduceMotion.matches && "IntersectionObserver" in window) {
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            start();
          } else {
            stop();
          }
        });
      },
      { threshold: 0.25 }
    );
    observer.observe(root);
  } else if (!reduceMotion.matches) {
    start();
  }

  const onMotionChange = () => {
    applyMotionPreference();
  };
  if (typeof reduceMotion.addEventListener === "function") {
    reduceMotion.addEventListener("change", onMotionChange);
  } else if (typeof reduceMotion.addListener === "function") {
    reduceMotion.addListener(onMotionChange);
  }
}
