import { $, $$ } from "./dom.js";

const REDUCED = window.matchMedia("(prefers-reduced-motion: reduce)");
const numberFormat = new Intl.NumberFormat("en-US");

function startCounters(gsap, ScrollTrigger) {
  const nodes = $$(".mission-stats-grid strong[data-count]");
  if (!nodes.length || REDUCED.matches) {
    return;
  }

  const run = (node) => {
    const target = Number(node.dataset.count);
    if (!Number.isFinite(target)) {
      return;
    }
    const counter = { value: 0 };
    node.textContent = "0";
    gsap.to(counter, {
      value: target,
      duration: 1.7,
      ease: "power2.out",
      onUpdate: () => {
        node.textContent = numberFormat.format(Math.round(counter.value));
      },
      onComplete: () => {
        node.textContent = numberFormat.format(target);
      }
    });
  };

  nodes.forEach((node) => {
    const rect = node.getBoundingClientRect();
    if (!ScrollTrigger || rect.top < window.innerHeight) {
      run(node);
      return;
    }
    ScrollTrigger.create({
      trigger: node,
      start: "top 92%",
      once: true,
      onEnter: () => run(node)
    });
  });
}

export function initIntro() {
  const root = document.documentElement;
  const veil = $(".intro-veil");
  const gsap = window.gsap;
  const ScrollTrigger = window.ScrollTrigger;

  if (!veil || !gsap || REDUCED.matches) {
    if (veil) {
      veil.style.display = "none";
    }
    root.classList.remove("intro-js");
    root.classList.add("intro-ready");
    return;
  }

  if (ScrollTrigger) {
    gsap.registerPlugin(ScrollTrigger);
  }

  const heroImg = $(".hero-media img");
  const copyItems = $$(".hero-copy > *");

  const finish = () => {
    veil.style.display = "none";
    root.classList.add("intro-ready");
    root.classList.remove("intro-js");
    startCounters(gsap, ScrollTrigger);
  };

  const timeline = gsap.timeline({
    defaults: { ease: "power3.out" },
    onComplete: finish
  });

  timeline
    .fromTo(
      ".intro-veil-inner",
      { autoAlpha: 0, y: 12 },
      { autoAlpha: 1, y: 0, duration: 0.4 }
    )
    .to(
      ".intro-veil-inner",
      { autoAlpha: 0, y: -10, duration: 0.25, ease: "power2.in" },
      "+=0.2"
    )
    .to(
      veil,
      { yPercent: -100, duration: 0.8, ease: "power4.inOut" },
      "-=0.05"
    )
    .to(
      heroImg,
      { opacity: 1, scale: 1, duration: 1.35, ease: "power3.out" },
      "-=0.55"
    )
    .to(
      copyItems,
      { opacity: 1, y: 0, duration: 0.7, stagger: 0.08 },
      "-=1.05"
    );
}
