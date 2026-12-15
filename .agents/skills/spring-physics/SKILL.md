---
name: spring-physics
description: Magnetic hover buttons, draggable physics elements and spring-damped motion curves. Use when interactions should feel physical rather than flat.
---

# Spring physics

Motion feels alive when it has mass: it accelerates, overshoots a little, and settles. Flat eased transitions cannot do that.

## Rules

1. **Use a spring, not a `cubic-bezier` with bounce.** Real springs take stiffness, damping and mass. CSS `linear()` supports baked springs if you cannot run JS.
2. **Magnetic buttons stay subtle:** pull at most 6px toward the cursor, ease back within 220ms after `pointerleave`.
3. **Snap back on blur and on Escape.** A displaced control must return to rest without a reload.
4. **Disabled, reduced motion and touch get no magnet.** `@media (hover: hover)` and `prefers-reduced-motion`.
5. **Dragging:** pointer capture (`setPointerCapture`), clamp to a container, and release without a jump.
6. **Never move the layout.** Animate `transform` only; the button keeps its box.
7. **Frame-rate independent springs.** Use delta time, clamp it, and stop the loop when the value settles (< 0.01).
8. **Focus ring stays on the element**, not on the displaced wrapper.
9. **One magnetic element per view.** Ten of them is a toy box.
10. **Respect the pointer:** pointermove listeners are passive and rAF-throttled.

## Pattern

```tsx
function useSpring(target: number, stiffness = 180, damping = 18) {
  const [value, setValue] = useState(target);
  const state = useRef({ v: target, velocity: 0 });

  useEffect(() => {
    let raf = 0;
    let last = 0;
    const tick = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.032) || 0.016;
      last = now;
      const s = state.current;
      const force = (target - s.v) * stiffness - s.velocity * damping;
      s.velocity += force * dt;
      s.v += s.velocity * dt;
      setValue(s.v);
      if (Math.abs(target - s.v) > 0.01 || Math.abs(s.velocity) > 0.01) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, stiffness, damping]);

  return value;
}
```

## Guardrails

- Springs run on the compositor only: `transform` and `opacity`.
- Kill the rAF loop on unmount and when the value settles.
- Test with a trackpad and a touchscreen: no stuck displacement after a fast swipe off the element.
