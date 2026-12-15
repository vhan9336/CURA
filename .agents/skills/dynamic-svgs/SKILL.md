---
name: dynamic-svgs
description: Scroll-linked stroke draws, glow filters and organic shape morphing in SVG. Use when a diagram should explain itself as the page moves.
---

# Dynamic SVGs

An SVG that draws itself explains faster than a paragraph. An SVG that shimmers explains nothing.

## Rules

1. **Stroke draw:** `stroke-dasharray: len; stroke-dashoffset: len`, animated to 0 on enter. Read the real length with `path.getTotalLength()`.
2. **Draw direction matters.** Author paths in reading order so the line grows the way the eye travels.
3. **Scroll-linked, not one-shot**, when the drawing is the content. `scrub: 1` with ScrollTrigger, or a CSS scroll timeline with `animation-timeline: view()`.
4. **Reduced motion:** show the finished path immediately (`stroke-dashoffset: 0`).
5. **Glow is a filter, used once:** `<filter id="glow"><feGaussianBlur stdDeviation="2"/><feMerge>…</feMerge></filter>`. Heavy blurs on many nodes tank the frame rate.
6. **Morph only between paths with identical command counts.** Otherwise use a library (flubber) or cross-fade.
7. **Keep the viewBox tight** and let CSS size the element: `width: 100%; height: auto`.
8. **Inline SVG needs `role="img"` and a `<title>`**, or `aria-hidden="true"` when it is decoration.
9. **Never animate `d` for long paths on a phone.** Rasterise or reduce points.
10. **Colour from tokens:** `stroke="currentColor"`, and the parent sets the colour.

## Pattern

```tsx
<svg viewBox="0 0 600 300" role="img" aria-labelledby="diagram-title">
  <title id="diagram-title">Signal path from sensor to controller</title>
  <path
    ref={pathRef}
    d="M20 150 H180 L220 90 H420 L460 150 H580"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    pathLength={1}
  />
</svg>
```

```css
.draw { stroke-dasharray: 1; stroke-dashoffset: 1; }
@supports (animation-timeline: view()) {
  .draw { animation: draw linear both; animation-timeline: view(); animation-range: cover 20% cover 70%; }
  @keyframes draw { to { stroke-dashoffset: 0; } }
}
@media (prefers-reduced-motion: reduce) { .draw { stroke-dashoffset: 0; } }
```

## Guardrails

- One filter per SVG, and no blur over a large area.
- Under ~80 path nodes per figure.
- The figure must be readable with no animation at all.
