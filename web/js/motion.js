const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
let started = false;

function initAnchors() {
  const gsap = window.gsap;
  if (gsap && window.ScrollTrigger) {
    gsap.registerPlugin(window.ScrollTrigger);
  }
  if (gsap && window.ScrollToPlugin) {
    gsap.registerPlugin(window.ScrollToPlugin);
  }

  document.addEventListener("click", (event) => {
    const link = event.target instanceof Element ? event.target.closest('a[href^="#"]') : null;
    if (!link) {
      return;
    }
    const href = link.getAttribute("href");
    if (!href || href === "#" || href.startsWith("#/") || link.hasAttribute("data-no-smooth")) {
      return;
    }
    const target = document.querySelector(href);
    if (!target) {
      return;
    }
    event.preventDefault();
    history.replaceState(null, "", href);
    if (reduceMotion.matches || !window.gsap || !window.ScrollToPlugin) {
      target.scrollIntoView({ behavior: reduceMotion.matches ? "auto" : "smooth", block: "start" });
      return;
    }
    window.gsap.to(window, {
      duration: 0.75,
      ease: "power2.inOut",
      scrollTo: { y: target, offsetY: 76 }
    });
  });
}

export function refreshMotion() {
  if (window.ScrollTrigger && !reduceMotion.matches) {
    window.ScrollTrigger.refresh();
  }
}

export function initMotion() {
  if (started) {
    return;
  }
  started = true;
  if (document.readyState === "complete") {
    window.setTimeout(initAnchors, 0);
  } else {
    window.addEventListener("load", () => window.setTimeout(initAnchors, 0), { once: true });
  }
}
