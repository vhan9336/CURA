import { $, $$ } from "./dom.js";

export function initPrivacyDemo() {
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
  const title = question.querySelector("[data-question-title]");
  const copy = question.querySelector("[data-question-copy]");
  const setRoom = (room) => {
    const loud = room === "loud";
    root.classList.toggle("is-loud", loud);
    buttons.forEach((button) => {
      const active = button.dataset.room === room;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", String(active));
    });
    if (loud) {
      title.textContent = "Are you safe?";
      copy.textContent = "One question. Nothing recorded.";
      status.textContent = "Loud sound. The level stays on this device.";
    } else {
      title.textContent = "All quiet";
      copy.textContent = "No question needed.";
      status.textContent = "Low level. CURA measures loudness only.";
    }
  };
  buttons.forEach((button) => {
    button.addEventListener("click", () => setRoom(button.dataset.room));
  });
}
