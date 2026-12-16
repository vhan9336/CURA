import { $, $$ } from "./dom.js";

const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

export function initStory() {
  const story = $("[data-story]");
  if (!story) {
    return;
  }
  const steps = $$("[data-story-jump]");
  const panels = $$("[data-story-panel]");
  const fill = $("[data-story-fill]");
  if (panels.length < 3) {
    return;
  }

  let current = -1;
  let trigger = null;
  let mode = "stack";
  const jumpTargets = [0.02, 0.52, 0.98];

  const setStep = (index) => {
    const next = Math.max(0, Math.min(panels.length - 1, index));
    if (next === current) {
      return;
    }
    current = next;
    steps.forEach((button, i) => {
      const active = i === next;
      button.classList.toggle("is-active", active);
      if (active) {
        button.setAttribute("aria-current", "step");
      } else {
        button.removeAttribute("aria-current");
      }
    });
    panels.forEach((panel, i) => {
      panel.classList.toggle("is-active", i === next);
    });
  };

  const jump = (index) => {
    const target = Math.max(0, Math.min(panels.length - 1, index));
    const behavior = reduceMotion.matches ? "auto" : "smooth";
    if (mode === "pinned" && trigger) {
      const y = trigger.start + (trigger.end - trigger.start) * jumpTargets[target];
      window.scrollTo({ top: y, behavior });
      return;
    }
    const top = panels[target].getBoundingClientRect().top + window.scrollY - 86;
    window.scrollTo({ top, behavior });
    setStep(target);
  };

  steps.forEach((button) => {
    button.addEventListener("click", () => jump(Number(button.dataset.storyJump)));
  });
  setStep(0);

  const gsap = window.gsap;
  const ScrollTrigger = window.ScrollTrigger;
  if (!gsap || !ScrollTrigger || reduceMotion.matches) {
    return;
  }
  gsap.registerPlugin(ScrollTrigger);

  const media = gsap.matchMedia();
  media.add("(min-width: 900px)", () => {
    try {
      document.documentElement.classList.add("motion");
      gsap.set(panels, { autoAlpha: 0, y: 24 });
      gsap.set(panels[0], { autoAlpha: 1, y: 0 });
      if (fill) {
        gsap.set(fill, { scaleX: 0, transformOrigin: "left center" });
      }
      current = -1;
      setStep(0);

      const timeline = gsap.timeline({
        scrollTrigger: {
          trigger: story,
          start: "top 82px",
          end: "bottom bottom",
          scrub: 0.8,
          invalidateOnRefresh: true,
          onUpdate: (self) => {
            const progress = self.progress;
            setStep(progress < 0.38 ? 0 : progress < 0.69 ? 1 : 2);
          },
          onRefresh: (self) => {
            const progress = self.progress;
            setStep(progress < 0.38 ? 0 : progress < 0.69 ? 1 : 2);
          }
        }
      });

      if (fill) {
        timeline.to(fill, { scaleX: 1, ease: "none", duration: 3 }, 0);
      }
      timeline
        .to(panels[0], { autoAlpha: 0, y: -22, duration: 0.34, ease: "power1.in" }, 0.9)
        .to(panels[1], { autoAlpha: 1, y: 0, duration: 0.42, ease: "power2.out" }, 1.04)
        .to(panels[1], { autoAlpha: 0, y: -22, duration: 0.34, ease: "power1.in" }, 1.86)
        .to(panels[2], { autoAlpha: 1, y: 0, duration: 0.42, ease: "power2.out" }, 2.0)
        .to({}, { duration: 0.001 }, 3);

      trigger = timeline.scrollTrigger;
      mode = "pinned";
      return () => {
        trigger = null;
        mode = "stack";
        document.documentElement.classList.remove("motion");
        gsap.set([...panels, fill].filter(Boolean), { clearProps: "all" });
      };
    } catch (error) {
      trigger = null;
      mode = "stack";
      document.documentElement.classList.remove("motion");
      gsap.set([...panels, fill].filter(Boolean), { clearProps: "all" });
      return undefined;
    }
  });
}
