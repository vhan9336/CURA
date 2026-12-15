---
name: interactive-cursors
description: Custom cursor followers that scale over targets, with light canvas particles that pause offscreen. Use when a site should feel hand-made, not templated.
---

# Interactive cursors

A custom cursor is a small signal of craft. It must never get in the way of the click.

## Rules

1. **Never remove the real cursor from inputs.** Use `cursor: none` on the body only, and restore `cursor: text` on inputs and `cursor: pointer` on links if the follower hides.
2. **The follower is decoration:** `pointer-events: none`, `aria-hidden="true"`, `position: fixed`, `transform: translate3d()`.
3. **Ease the follower, not the pointer.** Lerp at 0.15–0.25 per frame; the click still lands instantly.
4. **Morph over targets** with `data-cursor="link|drag|play"` and a size change of 1.6–2.4×. Label it only when the action is unclear.
5. **Touch and reduced motion disable it entirely.** `@media (hover: none)`, `(pointer: coarse)`, `prefers-reduced-motion`.
6. **Do not hide the native cursor on mobile.** There is no hover cursor there.
7. **Particles are also canvas:** under 60 live particles, DPR capped at 2, and the loop stops when the canvas is offscreen or the tab is hidden.
8. **Never block scrolling or selection.** No `preventDefault` on pointer moves.
9. **Hide the follower when the pointer leaves the window**, and on `blur`.
10. **Test the click path:** every interactive element must still activate with the follower on.

## Pattern

```tsx
useEffect(() => {
  if (matchMedia('(hover: none)').matches || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const el = dotRef.current!;
  let x = 0, y = 0, tx = 0, ty = 0, raf = 0;

  const move = (e: PointerEvent) => {
    tx = e.clientX; ty = e.clientY;
    const target = (e.target as HTMLElement).closest('[data-cursor]');
    el.dataset.mode = target?.getAttribute('data-cursor') ?? 'default';
  };
  const loop = () => {
    x += (tx - x) * 0.2; y += (ty - y) * 0.2;
    el.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    raf = requestAnimationFrame(loop);
  };
  window.addEventListener('pointermove', move, { passive: true });
  raf = requestAnimationFrame(loop);
  return () => { window.removeEventListener('pointermove', move); cancelAnimationFrame(raf); };
}, []);
```

```css
.cursor-dot {
  position: fixed; top: 0; left: 0; width: 10px; height: 10px;
  margin: -5px 0 0 -5px; border-radius: 999px;
  background: rgb(var(--forge-cyan));
  pointer-events: none; z-index: 90;
  transition: width 160ms var(--ease-out), height 160ms var(--ease-out), opacity 160ms;
}
.cursor-dot[data-mode='link'] { width: 24px; height: 24px; margin: -12px 0 0 -12px; }
```

## Guardrails

- The follower must be invisible in a screenshot of the page at rest.
- Kill the rAF loop on unmount; a leaked loop costs 60fps forever.
- Never put a follower above a modal's content: `z-index` below the dialog layer.
