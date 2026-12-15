import { $, $$ } from "./dom.js";

const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)");
let started = false;

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function initCursor() {
  if (!finePointer.matches || reduceMotion.matches) {
    return;
  }
  const ring = document.createElement("div");
  ring.className = "cursor-ring";
  ring.setAttribute("aria-hidden", "true");
  document.body.append(ring);

  let x = -100;
  let y = -100;
  let targetX = -100;
  let targetY = -100;
  let frame = 0;

  const hide = () => {
    ring.classList.remove("is-visible");
    if (frame) {
      cancelAnimationFrame(frame);
      frame = 0;
    }
  };

  const tick = () => {
    x += (targetX - x) * 0.2;
    y += (targetY - y) * 0.2;
    ring.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    if (Math.abs(targetX - x) > 0.2 || Math.abs(targetY - y) > 0.2) {
      frame = requestAnimationFrame(tick);
    } else {
      frame = 0;
    }
  };

  document.addEventListener(
    "pointermove",
    (event) => {
      if (document.body.classList.contains("app-mode")) {
        return;
      }
      targetX = event.clientX;
      targetY = event.clientY;
      ring.classList.add("is-visible");
      const target = event.target instanceof Element ? event.target.closest("a, button, [data-cursor]") : null;
      ring.classList.toggle("is-link", Boolean(target));
      if (!frame) {
        frame = requestAnimationFrame(tick);
      }
    },
    { passive: true }
  );
  document.documentElement.addEventListener("pointerleave", hide);
  window.addEventListener("blur", hide);
}

function initMagnet() {
  if (!finePointer.matches || reduceMotion.matches) {
    return;
  }
  const button = $(".magnet");
  if (!button) {
    return;
  }

  let rect = null;
  let x = 0;
  let y = 0;
  let velocityX = 0;
  let velocityY = 0;
  let targetX = 0;
  let targetY = 0;
  let frame = 0;
  let last = 0;

  const settle = () => {
    x = 0;
    y = 0;
    velocityX = 0;
    velocityY = 0;
    targetX = 0;
    targetY = 0;
    button.style.transform = "";
    button.style.willChange = "";
  };

  const tick = (now) => {
    const dt = Math.min((now - last) / 1000, 0.032) || 0.016;
    last = now;
    const stiffness = 180;
    const damping = 18;
    velocityX += ((targetX - x) * stiffness - velocityX * damping) * dt;
    velocityY += ((targetY - y) * stiffness - velocityY * damping) * dt;
    x += velocityX * dt;
    y += velocityY * dt;
    button.style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0)`;
    if (Math.abs(targetX - x) > 0.05 || Math.abs(targetY - y) > 0.05 || Math.abs(velocityX) > 0.05) {
      frame = requestAnimationFrame(tick);
    } else {
      frame = 0;
      settle();
    }
  };

  const start = () => {
    if (!frame) {
      last = performance.now();
      frame = requestAnimationFrame(tick);
    }
  };

  button.addEventListener("pointerenter", () => {
    rect = button.getBoundingClientRect();
    button.style.willChange = "transform";
  });

  button.addEventListener(
    "pointermove",
    (event) => {
      if (!rect) {
        rect = button.getBoundingClientRect();
      }
      targetX = clamp((event.clientX - (rect.left + rect.width / 2)) * 0.14, -6, 6);
      targetY = clamp((event.clientY - (rect.top + rect.height / 2)) * 0.14, -5, 5);
      start();
    },
    { passive: true }
  );

  button.addEventListener("pointerleave", () => {
    rect = null;
    targetX = 0;
    targetY = 0;
    start();
  });

  window.addEventListener("blur", () => {
    rect = null;
    settle();
  });
}

function initSpotlight() {
  const card = $("[data-spotlight]");
  if (!card || !finePointer.matches) {
    return;
  }
  let frame = 0;
  card.addEventListener(
    "pointermove",
    (event) => {
      if (frame) {
        return;
      }
      frame = requestAnimationFrame(() => {
        const rect = card.getBoundingClientRect();
        card.style.setProperty("--mx", `${event.clientX - rect.left}px`);
        card.style.setProperty("--my", `${event.clientY - rect.top}px`);
        frame = 0;
      });
    },
    { passive: true }
  );
}

function initGsap() {
  const gsap = window.gsap;
  if (!gsap) {
    return;
  }
  const ScrollTrigger = window.ScrollTrigger;
  if (ScrollTrigger) {
    gsap.registerPlugin(ScrollTrigger);
  }
  if (window.ScrollToPlugin) {
    gsap.registerPlugin(window.ScrollToPlugin);
  }

  if (!reduceMotion.matches) {
    const targets = $$(".hero-copy > *, .signal-frame");
    try {
      if (targets.length) {
        gsap.from(targets, {
          y: 18,
          autoAlpha: 0,
          duration: 0.75,
          stagger: 0.07,
          ease: "power3.out",
          clearProps: "all"
        });
      }
    } catch (error) {
      gsap.set(targets, { clearProps: "all" });
    }
  }

  if (ScrollTrigger && !reduceMotion.matches) {
    const media = gsap.matchMedia();
    media.add("(min-width: 768px)", () => {
      const story = $("[data-story]");
      const panels = $$("[data-story-panel]");
      const fill = $("[data-story-fill]");
      if (!story || panels.length < 3 || !fill) {
        return;
      }
      try {
        document.documentElement.classList.add("motion");
        gsap.set(panels.slice(1), { autoAlpha: 0, y: 26 });
        gsap.set(fill, { scaleY: 0.08, transformOrigin: "top" });
        const timeline = gsap.timeline({
          scrollTrigger: {
            trigger: story,
            start: "top top",
            end: "bottom bottom",
            scrub: 1
          }
        });
        timeline
          .to(fill, { scaleY: 1, ease: "none", duration: 3 }, 0)
          .to(panels[0], { autoAlpha: 0, y: -16, duration: 0.35, ease: "none" }, 0.9)
          .to(panels[1], { autoAlpha: 1, y: 0, duration: 0.4, ease: "none" }, 1.05)
          .to(panels[1], { autoAlpha: 0, y: -16, duration: 0.35, ease: "none" }, 1.9)
          .to(panels[2], { autoAlpha: 1, y: 0, duration: 0.4, ease: "none" }, 2.05);
        return () => {
          document.documentElement.classList.remove("motion");
          gsap.set([...panels, fill], { clearProps: "all" });
        };
      } catch (error) {
        document.documentElement.classList.remove("motion");
        gsap.set([...panels, fill], { clearProps: "all" });
        return undefined;
      }
    });
  }

  document.addEventListener("click", (event) => {
    const link = event.target.closest('a[href^="#"]');
    if (!link) {
      return;
    }
    const href = link.getAttribute("href");
    if (!href || href === "#" || href.startsWith("#/")) {
      return;
    }
    const target = document.querySelector(href);
    if (!target) {
      return;
    }
    event.preventDefault();
    history.replaceState(null, "", href);
    if (reduceMotion.matches || !window.ScrollToPlugin) {
      target.scrollIntoView({ behavior: reduceMotion.matches ? "auto" : "smooth", block: "start" });
      return;
    }
    gsap.to(window, {
      duration: 0.7,
      ease: "power2.inOut",
      scrollTo: { y: target, offsetY: 76 }
    });
  });
}

function initShader() {
  const canvas = $("[data-shader]");
  if (!canvas) {
    return;
  }
  const load = () => {
    import("./shader.js")
      .then((module) => module.initShader(canvas))
      .catch(() => {
        // The CSS gradient is the fallback.
      });
  };
  if ("requestIdleCallback" in window) {
    window.requestIdleCallback(load, { timeout: 1400 });
  } else {
    window.setTimeout(load, 320);
  }
}

function begin() {
  initGsap();
  initShader();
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
  initCursor();
  initMagnet();
  initSpotlight();
  if (document.readyState === "complete") {
    window.setTimeout(begin, 0);
  } else {
    window.addEventListener("load", () => window.setTimeout(begin, 0), { once: true });
  }
}
