---
name: fast-load
description: Lazy loading, route splitting and lean dependencies to keep first paint small. Use when a bundle grows or a page feels slow.
---

# Fast load

The first screen is the product. Everything else can wait.

## Rules

1. **Route split with `lazy()` and `<Suspense>`.** A landing page should not ship the editor or the 3D scene.
2. **`loading="lazy"` on offscreen media**, and `decoding="async"`.
3. **Fonts:** two families maximum, `display=swap`, `preconnect` to the font host. No five weights of one face.
4. **No new dependency for a small job.** A date format, a debounce and a class merge are ten lines each.
5. **Check the size before adding:** `pnpm why <pkg>` and the bundle report. Over 50KB gzipped needs a reason.
6. **Reserve space** for images and embeds so nothing jumps. Jumps count as slowness.
7. **Heavy 3D or canvas work** loads after first paint, pauses when offscreen, and has a static fallback.
8. **Aim under 200KB gzipped** for the entry bundle of a content site.
9. **Debounce resize and scroll work**, and prefer CSS over JavaScript for effects.
10. **Measure:** Lighthouse, throttled to slow 4G, before and after.

## Example

```tsx
const HeroScene = lazy(() => import('@components/visuals/HeroScene'));

<section>
  <Suspense fallback={<div className="aspect-square rounded-[var(--radius-surface)] bg-forge-panel-2" />}>
    <HeroScene />
  </Suspense>
</section>
```

## Check

Open the network panel with cache disabled. The first paint must not wait for the editor chunk or a font weight nobody uses.
