// Add the gallery and intro classes before first paint so hidden initial states do not flash.
// If a module never starts, remove its class so content stays visible.
document.documentElement.classList.add("gallery-js", "intro-js");

window.setTimeout(() => {
  const root = document.documentElement;
  if (!root.classList.contains("gallery-ready")) {
    root.classList.remove("gallery-js");
  }
  if (!root.classList.contains("intro-ready")) {
    root.classList.remove("intro-js");
  }
}, 4000);
