import { $, $$ } from "./dom.js";

const REDUCED = window.matchMedia("(prefers-reduced-motion: reduce)");

const REVEAL_CONFIGS = {
  "wipe-up": {
    from: { clipPath: "inset(100% 0 0 0)" },
    to: { clipPath: "inset(0% 0 0 0)" },
    target: "img"
  },
  "wipe-left": {
    from: { clipPath: "inset(0 100% 0 0)" },
    to: { clipPath: "inset(0 0% 0 0)" },
    target: "img"
  },
  "wipe-right": {
    from: { clipPath: "inset(0 0 0 100%)" },
    to: { clipPath: "inset(0 0 0 0%)" },
    target: "img"
  },
  "scale-up": {
    from: { scale: 0.85, opacity: 0 },
    to: { scale: 1, opacity: 1 },
    target: "self"
  },
  parallax: {
    from: { yPercent: 15, opacity: 0 },
    to: { yPercent: 0, opacity: 1 },
    target: "self",
    scrub: true
  }
};

function revealAll() {
  $$("[data-reveal]").forEach((node) => node.classList.add("is-revealed"));
  $$(".reveal-caption").forEach((node) => node.classList.add("is-revealed"));
}

function initPreloading() {
  // Grid images sit near the first gallery view. Load them early for a smooth reveal.
  $$(".gallery-grid img[loading='lazy']").forEach((img) => {
    img.loading = "eager";
  });
  // Feature images share one pinned viewport, so decode all of them ahead of time.
  $$(".feature-image img").forEach((img) => {
    img.loading = "eager";
    img.decoding = "async";
  });
}

function initStaggerReveal(group, gsap, ScrollTrigger) {
  const items = $$(".stagger-item", group);
  if (!items.length) {
    return;
  }

  items.forEach((item) => {
    const img = item.querySelector("img");
    if (img) {
      gsap.set(img, { clipPath: "inset(100% 0 0 0)" });
    }
  });

  ScrollTrigger.create({
    trigger: group,
    start: "top 80%",
    onEnter: () => {
      items.forEach((item, index) => {
        const img = item.querySelector("img");
        const caption = item.querySelector(".reveal-caption");
        const delay = index * 0.15;
        if (img) {
          gsap.to(img, {
            clipPath: "inset(0% 0 0 0)",
            duration: 1.0,
            delay,
            ease: "power3.out"
          });
        }
        if (caption) {
          gsap.to(caption, {
            opacity: 1,
            y: 0,
            duration: 0.6,
            delay: delay + 0.22,
            ease: "power2.out"
          });
        }
      });
    },
    once: true
  });
}

function animateCaption(el, gsap, { start = "top 80%", delay = 0.22 } = {}) {
  const figure = el.closest("figure");
  const caption = figure ? figure.querySelector(".reveal-caption") : null;
  if (!caption) {
    return;
  }
  gsap.to(caption, {
    opacity: 1,
    y: 0,
    duration: 0.6,
    delay,
    ease: "power2.out",
    scrollTrigger: {
      trigger: el,
      start,
      toggleActions: "play none none reset"
    }
  });
}

function initReveals(gsap, ScrollTrigger) {
  $$("[data-reveal]").forEach((el) => {
    const type = el.dataset.reveal;
    if (type === "stagger") {
      initStaggerReveal(el, gsap, ScrollTrigger);
      return;
    }

    const config = REVEAL_CONFIGS[type];
    if (!config) {
      return;
    }
    const target = config.target === "img" ? el.querySelector("img") : el;
    if (!target) {
      return;
    }

    if (config.scrub) {
      gsap.fromTo(target, config.from, {
        ...config.to,
        scrollTrigger: {
          trigger: el,
          start: "top 85%",
          end: "top 45%",
          scrub: 0.5
        }
      });
      animateCaption(el, gsap, { start: "top 70%", delay: 0.15 });
      return;
    }

    gsap.fromTo(target, config.from, {
      ...config.to,
      duration: 1.2,
      ease: "power3.out",
      scrollTrigger: {
        trigger: el,
        start: "top 80%",
        toggleActions: "play none none reset"
      }
    });
    animateCaption(el, gsap);
  });
}

function initParallax(gsap) {
  $$('[data-reveal="parallax"] img').forEach((img) => {
    const frame = img.closest(".reveal-media");
    if (!frame) {
      return;
    }
    gsap.to(img, {
      yPercent: -8,
      ease: "none",
      scrollTrigger: {
        trigger: frame,
        start: "top bottom",
        end: "bottom top",
        scrub: true
      }
    });
  });
}

function initFeatureCrossfade(gsap, ScrollTrigger) {
  const section = $("#gallery-feature");
  if (!section) {
    return;
  }
  const frames = $$(".feature-image", section);
  if (frames.length < 2) {
    return;
  }

  const mm = gsap.matchMedia();
  mm.add("(min-width: 769px) and (prefers-reduced-motion: no-preference)", () => {
    const show = (index) => {
      frames.forEach((frame, i) => {
        frame.classList.toggle("is-active", i === index);
      });
    };

    show(0);
    const trigger = ScrollTrigger.create({
      trigger: section,
      start: "top top",
      end: "bottom bottom",
      scrub: 0.3,
      onUpdate: (self) => {
        const index = Math.min(frames.length - 1, Math.floor(self.progress * frames.length));
        show(index);
      }
    });

    return () => trigger.kill();
  });
}

export function initGallery() {
  document.documentElement.classList.add("gallery-ready");

  const gsap = window.gsap;
  const ScrollTrigger = window.ScrollTrigger;
  if (!gsap || !ScrollTrigger) {
    revealAll();
    return;
  }

  gsap.registerPlugin(ScrollTrigger);

  if (REDUCED.matches) {
    revealAll();
    return;
  }

  initPreloading();
  initReveals(gsap, ScrollTrigger);
  initParallax(gsap);
  initFeatureCrossfade(gsap, ScrollTrigger);
}
