import { $, $$ } from "./dom.js";
import { initLabs } from "./labs.js";
import { initStory } from "./story.js";

const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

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

function initReveals() {
  if (reduceMotion.matches || !("IntersectionObserver" in window)) {
    return;
  }
  const items = $$("[data-reveal]");
  if (!items.length) {
    return;
  }
  document.documentElement.classList.add("motion-ready");
  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add("is-visible");
          observer.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.12, rootMargin: "0px 0px -8% 0px" }
  );
  items.forEach((item) => {
    const order = Number(item.dataset.reveal) || 0;
    if (order > 0) {
      item.style.setProperty("--reveal-delay", `${order * 65}ms`);
    }
    observer.observe(item);
  });
}

function initHeroIntro() {
  if (reduceMotion.matches) {
    return;
  }
  const gsap = window.gsap;
  if (!gsap) {
    return;
  }
  const lines = $$(".hero h1 .h1-inner");
  const items = $$("[data-hero-anim]");
  const stage = $("[data-signal-frame]");
  try {
    if (lines.length) {
      gsap.from(lines, {
        yPercent: 112,
        duration: 0.9,
        stagger: 0.08,
        delay: 0.05,
        ease: "power4.out",
        clearProps: "transform"
      });
    }
    if (items.length) {
      gsap.from(items, {
        y: 18,
        autoAlpha: 0,
        duration: 0.75,
        stagger: 0.07,
        delay: 0.16,
        ease: "power3.out",
        clearProps: "opacity,visibility,transform"
      });
    }
    if (stage) {
      gsap.from(stage, {
        y: 26,
        autoAlpha: 0,
        scale: 0.985,
        duration: 0.95,
        delay: 0.12,
        ease: "power3.out",
        clearProps: "opacity,visibility,transform"
      });
    }
  } catch (error) {
    // Content stays visible if animation setup fails.
  }
}

function initHeroDeck() {
  const deck = $("[data-deck]");
  if (!deck) {
    return;
  }
  const cards = $$("[data-deck-card]", deck);
  if (!cards.length) {
    return;
  }
  const dots = $$("[data-deck-dot]");
  const weekButtons = $$("[data-week-day]", deck);
  const weekTitle = $("[data-week-title]", deck);
  const weekText = $("[data-week-text]", deck);
  const hero = deck.closest(".hero");
  const heroScroll = hero ? hero.querySelector(".hero-scroll") : null;
  const desktop = window.matchMedia("(min-width: 981px)");
  const total = cards.length;
  let activeIndex = 0;
  let scrollMode = "off";
  let ticking = false;

  const initialViewName = (card) => {
    if (card.dataset.initialView) {
      return card.dataset.initialView;
    }
    const first = card.querySelector(".demo-view");
    return first ? first.dataset.demoView || "ask" : "ask";
  };

  const setCardTabindex = (card, interactive) => {
    $$("button, a, input, [tabindex]", card).forEach((el) => {
      if (!interactive || el.closest(".demo-view[hidden]")) {
        el.setAttribute("tabindex", "-1");
      } else {
        el.removeAttribute("tabindex");
      }
    });
  };

  const setView = (card, name, { focus = false } = {}) => {
    const views = $$(".demo-view", card);
    if (!views.length) {
      return;
    }
    const target = views.find((view) => view.dataset.demoView === name) || views[0];
    views.forEach((view) => {
      view.hidden = view !== target;
    });
    card.dataset.currentView = target.dataset.demoView;
    setCardTabindex(card, card === cards[activeIndex]);
    if (focus) {
      const button = target.querySelector("button");
      if (button) {
        button.focus({ preventScroll: true });
      }
    }
  };

  const updateWeek = (button) => {
    weekButtons.forEach((day) => {
      const on = day === button;
      day.classList.toggle("is-active", on);
      day.setAttribute("aria-pressed", String(on));
    });
    if (weekTitle) {
      weekTitle.textContent = button.dataset.title || "";
    }
    if (weekText) {
      weekText.textContent = button.dataset.detail || "";
    }
  };

  const showCard = (index, { initial = false } = {}) => {
    const nextIndex = ((index % total) + total) % total;
    activeIndex = nextIndex;
    cards.forEach((card, i) => {
      const active = i === activeIndex;
      const isNext = i === (activeIndex + 1) % total;
      const isPrev = i === (activeIndex - 1 + total) % total;
      card.classList.toggle("is-active", active);
      card.classList.toggle("is-next", !active && isNext);
      card.classList.toggle("is-prev", !active && isPrev);
      card.classList.toggle("is-back", !active && !isNext && !isPrev);
      card.setAttribute("aria-hidden", String(!active));
      setView(card, initialViewName(card));
    });
    const card = cards[activeIndex];
    dots.forEach((dot, i) => {
      const on = i === activeIndex;
      dot.classList.toggle("is-active", on);
      if (on) {
        dot.setAttribute("aria-current", "true");
      } else {
        dot.removeAttribute("aria-current");
      }
    });
    if (!initial) {
      // Keep focus inside the newly active card when it was moved by controls.
      setCardTabindex(card, true);
    }
  };

  const clamp01 = (value) => Math.max(0, Math.min(1, value));

  // Scroll range that maps to the four cards. The hero pins on wide screens;
  // smaller screens use the deck's own travel through the viewport.
  const scrollRange = () => {
    if (scrollMode === "pin" && heroScroll) {
      const rect = heroScroll.getBoundingClientRect();
      const span = heroScroll.offsetHeight - window.innerHeight;
      if (span <= 0) {
        return null;
      }
      return { start: rect.top + window.scrollY, span };
    }
    if (scrollMode === "deck") {
      const rect = deck.getBoundingClientRect();
      const span = window.innerHeight * 0.4 + rect.height;
      if (span <= 0) {
        return null;
      }
      return { start: rect.top + window.scrollY - window.innerHeight * 0.8, span };
    }
    return null;
  };

  const updateFromScroll = () => {
    const range = scrollRange();
    if (!range) {
      return;
    }
    const progress = clamp01((window.scrollY - range.start) / range.span);
    const index = Math.min(total - 1, Math.floor(progress * total));
    if (index !== activeIndex) {
      showCard(index);
    }
  };

  const onScroll = () => {
    if (ticking || scrollMode === "off") {
      return;
    }
    ticking = true;
    window.requestAnimationFrame(() => {
      ticking = false;
      updateFromScroll();
    });
  };

  const syncMode = () => {
    const next = reduceMotion.matches ? "off" : desktop.matches && heroScroll ? "pin" : "deck";
    if (next === scrollMode) {
      return;
    }
    scrollMode = next;
    if (hero) {
      hero.classList.toggle("is-scroll-deck", next === "pin");
    }
    updateFromScroll();
  };

  const onResize = () => {
    syncMode();
    updateFromScroll();
  };

  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", onResize);
  if (desktop.addEventListener) {
    desktop.addEventListener("change", syncMode);
  }
  if (reduceMotion.addEventListener) {
    reduceMotion.addEventListener("change", syncMode);
  }

  deck.addEventListener("click", (event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) {
      return;
    }
    const card = target.closest("[data-deck-card]");
    if (!card || cards.indexOf(card) !== activeIndex) {
      return;
    }
    const week = target.closest("[data-week-day]");
    if (week) {
      event.preventDefault();
      updateWeek(week);
      return;
    }
    const go = target.closest("[data-go]");
    if (go) {
      event.preventDefault();
      setView(card, go.dataset.go || initialViewName(card), { focus: true });
    }
  });

  dots.forEach((dot, i) => {
    dot.addEventListener("click", () => {
      if (i === activeIndex) {
        return;
      }
      const range = scrollRange();
      if (range) {
        window.scrollTo({ top: range.start + range.span * ((i + 0.5) / total), behavior: "smooth" });
        return;
      }
      showCard(i);
    });
  });

  showCard(0, { initial: true });
  syncMode();
}

export function initLanding() {
  initHeader();
  if (!$("#landing")) {
    return;
  }
  initReveals();
  initHeroIntro();
  initHeroDeck();
  initStory();
  initLabs();
}
