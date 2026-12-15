---
name: 3d-webgl-scenes
description: Interactive 3D hero elements and floating geometry with Three.js or React Three Fiber, mouse-parallax camera motion and full canvas cleanup. Use when a landing page needs a real 3D centrepiece.
---

# 3D WebGL scenes

A 3D scene is a product demo, not a screensaver. It reacts to the pointer, runs only when visible, and leaves nothing behind.

## Rules

1. **One scene per page.** Two WebGL contexts on a landing page doubles the cost for no gain.
2. **Lazy load the scene** behind `<Suspense>` with a sized fallback, so first paint never waits for WebGL.
3. **Mouse parallax is small:** camera or group rotation within ±0.12 rad, eased with `lerp(…, 0.06)` per frame. Never map raw pointer to rotation.
4. **Clamp the frame delta** (`Math.min(dt, 0.05)`) so a background tab does not teleport the scene on return.
5. **Pause offscreen and on hidden tabs:** `IntersectionObserver` plus `visibilitychange`. No idle GPU burn.
6. **Reduce motion means no idle spin.** Render one frame and leave it; pointer input may still re-render.
7. **Cap pixel ratio:** `Math.min(devicePixelRatio, 2)`.
8. **Cleanup is not optional.** Dispose every geometry, material and texture, call `renderer.dispose()` and `forceContextLoss()`, and remove the canvas. Remove all listeners and observers.
9. **Read theme colours from CSS tokens** at mount and on theme change, so the scene follows the palette.
10. **Fallback:** a bordered empty box if the renderer cannot start. Log once, never throw.

## Pattern

```tsx
useEffect(() => {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  host.appendChild(renderer.domElement);

  let frameId: number | null = null;
  let inView = true;
  let last = 0;
  const pointer = new THREE.Vector2();
  const target = new THREE.Vector2();

  const loop = (now: number) => {
    const dt = last === 0 ? 0 : Math.min((now - last) / 1000, 0.05);
    last = now;
    target.lerp(pointer, 0.06);
    group.rotation.y = target.x * 0.12 + spin;
    group.rotation.x = target.y * 0.08;
    renderer.render(scene, camera);
    frameId = requestAnimationFrame(loop);
  };

  const onPointer = (e: PointerEvent) => {
    pointer.set((e.clientX / innerWidth - 0.5) * 2, (e.clientY / innerHeight - 0.5) * 2);
  };
  host.addEventListener('pointermove', onPointer, { passive: true });

  return () => {
    if (frameId) cancelAnimationFrame(frameId);
    host.removeEventListener('pointermove', onPointer);
    renderer.dispose();
    renderer.forceContextLoss();
    renderer.domElement.remove();
  };
}, []);
```

## Guardrails

- Under 60 draw calls and 100k triangles for a hero.
- No post-processing chain on a marketing page; it costs more than the scene.
- Test with the GPU disabled: the fallback must appear and the page must still look finished.
