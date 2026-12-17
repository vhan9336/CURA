import { $, $$ } from "./dom.js";
import { initPrivacyDemo } from "./labs.js";

function initHeader() {
  const links = $$("[data-nav-link]");
  if (!links.length) {
    return;
  }
  let ticking = false;

  const update = () => {
    ticking = false;
    const line = Math.min(window.innerHeight * 0.36, 300) + 70;
    let activeHref = "";
    links.forEach((link) => {
      const href = link.getAttribute("href");
      const section = href && href.startsWith("#") ? document.querySelector(href) : null;
      if (!section) {
        return;
      }
      const rect = section.getBoundingClientRect();
      if (rect.top <= line && rect.bottom > line) {
        activeHref = href;
      }
    });
    links.forEach((link) => {
      const on = link.getAttribute("href") === activeHref;
      link.classList.toggle("is-active", on);
      if (on) {
        link.setAttribute("aria-current", "location");
      } else {
        link.removeAttribute("aria-current");
      }
    });
  };

  const request = () => {
    if (!ticking) {
      ticking = true;
      window.requestAnimationFrame(update);
    }
  };

  window.addEventListener("scroll", request, { passive: true });
  window.addEventListener("resize", request);
  document.addEventListener("cura:view-rendered", request);
  update();
}

function initHeroDemo() {
  const card = $("[data-demo]");
  if (!card) {
    return;
  }
  const views = $$("[data-demo-view]", card);
  if (!views.length) {
    return;
  }

  const show = (name, { focus = false } = {}) => {
    const target = views.find((view) => view.dataset.demoView === name) || views[0];
    views.forEach((view) => {
      view.hidden = view !== target;
    });
    if (focus) {
      const button = target.querySelector("button");
      if (button) {
        button.focus({ preventScroll: true });
      }
    }
  };

  card.addEventListener("click", (event) => {
    const target = event.target instanceof Element ? event.target.closest("[data-go]") : null;
    if (!target) {
      return;
    }
    event.preventDefault();
    show(target.dataset.go || views[0].dataset.demoView, { focus: true });
  });
}

export function initLanding() {
  initHeader();
  if (!$("#landing")) {
    return;
  }
  initHeroDemo();
  initPrivacyDemo();
}
