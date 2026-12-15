---
name: specular-surfaces
description: Layered glass cards with backdrop blur, hairline gradient borders and a mouse-tracking spotlight glare. Use when surfaces need depth without noise.
---

# Specular surfaces

Glass reads as depth only when the blur, the edge and the light agree. Otherwise it is a grey box.

## Rules

1. **Blur is bounded:** `backdrop-filter: blur(12px) saturate(1.2)`. Above 20px it costs more than it shows.
2. **A glass card needs something behind it.** Without texture or colour underneath, blur is invisible. Pair with a gradient or image layer.
3. **Hairline gradient border:** a 1px `linear-gradient` in a mask, or `box-shadow: inset 0 1px 0 rgba(255,255,255,.14)` for the top light.
4. **Spotlight glare:** one `radial-gradient` positioned with CSS variables updated from `pointermove`, throttled to `requestAnimationFrame`.
5. **Rest state:** glare at 0 opacity. It appears on hover only, and leaves on `pointerleave`.
6. **Text contrast is the constraint.** Check body text over the card at both the brightest and darkest backdrop point.
7. **Never stack three glass layers.** One blurred surface over one background layer.
8. **Touch devices never get hover glare.** Guard with `@media (hover: hover)`.
9. **Do not animate `backdrop-filter`.** It repaints the whole area.
10. **Fallback:** `@supports not (backdrop-filter: blur(1px))` gives a solid surface at 0.9 alpha.

## Pattern

```tsx
function GlassCard({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const onMove = (e: React.PointerEvent) => {
    const r = ref.current!.getBoundingClientRect();
    ref.current!.style.setProperty('--mx', `${e.clientX - r.left}px`);
    ref.current!.style.setProperty('--my', `${e.clientY - r.top}px`);
  };
  return (
    <div ref={ref} onPointerMove={onMove} className="glass-spot">
      {children}
    </div>
  );
}
```

```css
.glass-spot {
  position: relative;
  backdrop-filter: blur(12px) saturate(1.15);
  border-radius: var(--radius-surface);
  border: 1px solid rgb(var(--forge-line));
}
.glass-spot::after {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: inherit;
  pointer-events: none;
  opacity: 0;
  transition: opacity 200ms var(--ease-out);
  background: radial-gradient(220px circle at var(--mx) var(--my), rgb(255 255 255 / 0.16), transparent 65%);
}
.glass-spot:hover::after { opacity: 1; }
@media (hover: none) { .glass-spot::after { display: none; } }
```

## Guardrails

- Two blurred surfaces maximum on one screen.
- Repaint check: the glare must not trigger layout. Use `transform`/`opacity` only if animating.
