---
name: scrollytelling-motion
description: Scroll-scrubbed animations, pinned showcases and layered parallax with GSAP ScrollTrigger or CSS scroll timelines. Use when a story needs to move with the scroll.
---

# Scrollytelling

Scroll is a scrubber, not a trigger. The user controls the pace, and nothing hides content that already exists.

## Rules

1. **Scrub, do not fire.** `scrub: 1` ties progress to the scroll position. A one-shot entrance that hides text is a bug: the reader may never trigger it.
2. **Pinned sections need a defined height.** `end: '+=100%'` per panel, and `pinSpacing` left on.
3. **One ScrollTrigger per idea.** Ten triggers on one paragraph fight each other.
4. **Parallax depth is layered:** background 0.1×, mid 0.3×, foreground 0.6×. More than three layers looks broken.
5. **Kill on unmount:** `ScrollTrigger.getAll().forEach(t => t.kill())` or use `gsap.context()` and revert.
6. **Reduced motion:** no pin, no scrub, all content at rest and readable.
7. **Never hijack the wheel.** No `preventDefault` on scroll, no fake smooth scrolling.
8. **Mobile:** skip pinning under 640px and fall back to a normal stacked layout.
9. **`will-change: transform` only while the tween is active**, not forever.
10. **Text stays selectable.** Animate transforms and opacity, not the paragraph itself.

## Pattern

```tsx
useEffect(() => {
  if (prefersReducedMotion()) return;
  const ctx = gsap.context(() => {
    gsap.to('.panel-1', {
      yPercent: -20,
      ease: 'none',
      scrollTrigger: { trigger: '.story', start: 'top top', end: '+=200%', scrub: 1, pin: true },
    });
    gsap.to('.panel-2', {
      yPercent: -60,
      ease: 'none',
      scrollTrigger: { trigger: '.story', start: 'top top', end: '+=200%', scrub: 1 },
    });
  }, rootRef);
  return () => ctx.revert();
}, []);
```

## Guardrails

- Check the pinned section on a short laptop viewport (768px tall). Content must stay inside.
- Measure: scroll performance should stay at 60fps with DevTools' paint flashing off.
- Give every pinned section a real end: the next section must start on time, with no gap.
