---
name: showpiece-typography
description: Oversized display headers with gradient fills, seamless marquees and kinetic character reveals. Use when the headline is the design.
---

# Showpiece typography

One line carries the page. Everything else gets out of its way.

## Rules

1. **Oversized means fluid:** `clamp(2.5rem, 8vw, 7rem)`, `line-height: 0.92`, `letter-spacing: -0.03em`.
2. **Gradient text is a fill, not a colour:** `background-clip: text; color: transparent`, with a gradient that has a real light direction.
3. **Animated gradients run at 8–20s** and pause on `prefers-reduced-motion`.
4. **Marquees use duplicated content and `translate3d`.** Two identical tracks, `animation: marquee 28s linear infinite`, `will-change: transform` only on the moving track.
5. **Seamless marquee maths:** the track holds exactly two copies of the row and moves by `-50%`.
6. **Character scramble reveals** resolve in under 600ms, end on the true string, and stay readable if JS never runs (render the final text server-side).
7. **Never scramble body copy.** One line, once, on load.
8. **Contrast over gradients:** test the text against the lightest and darkest stop.
9. **Caps lock at scale:** all-caps display needs a wider tracking (0.02em) and a shorter line, or it shouts.
10. **Selection and copy must still work.** `user-select: text` on the headline.

## Pattern

```css
.marquee { overflow: hidden; mask-image: linear-gradient(90deg, transparent, #000 8%, #000 92%, transparent); }
.marquee__track { display: flex; width: max-content; animation: marquee 28s linear infinite; }
@keyframes marquee { from { transform: translate3d(0, 0, 0); } to { transform: translate3d(-50%, 0, 0); } }

.display {
  font-size: clamp(2.5rem, 8vw, 7rem);
  line-height: 0.92;
  letter-spacing: -0.03em;
  background: linear-gradient(100deg, rgb(var(--forge-text)), rgb(var(--forge-cyan)) 70%);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
}
@media (prefers-reduced-motion: reduce) { .marquee__track { animation: none; } }
```

## Guardrails

- Gradient text needs a solid fallback colour for print and forced-colours mode.
- A marquee must not steal scroll: `pointer-events: none` unless it is clickable.
- Check the headline at 320px: it must wrap in two or three lines, never overflow.
