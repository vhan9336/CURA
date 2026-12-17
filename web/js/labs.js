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
      status.textContent = "Loud sound. The level stays on this device. Only a question appears.";
    } else {
      title.textContent = "No question needed";
      copy.textContent = "The room is quiet.";
      status.textContent = "Low level. CURA listens for loudness only and never records audio.";
    }
  };
  buttons.forEach((button) => {
    button.addEventListener("click", () => setRoom(button.dataset.room));
  });
}
