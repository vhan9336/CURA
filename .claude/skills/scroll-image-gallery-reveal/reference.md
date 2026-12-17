# Reference: Editorial Image Gallery with Scroll-Choreographed Reveals

## Clip-path reveal reference

### Directional wipes using `inset()`

| Direction | Start state | End state | Visual |
|---|---|---|---|
| Wipe up | `inset(100% 0 0 0)` | `inset(0 0 0 0)` | Bottom edge sweeps upward |
| Wipe down | `inset(0 0 100% 0)` | `inset(0 0 0 0)` | Top edge sweeps downward |
| Wipe left | `inset(0 100% 0 0)` | `inset(0 0 0 0)` | Right edge sweeps leftward |
| Wipe right | `inset(0 0 0 100%)` | `inset(0 0 0 0)` | Left edge sweeps rightward |

`inset(top right bottom left)` defines the inward offset of each edge. `inset(100% 0 0 0)` means the top edge is pushed to the bottom, hiding everything.

### Diagonal wipe using `polygon()`

```css
/* Start: collapsed to left edge */
clip-path: polygon(0 0, 0 0, 0 100%, 0 100%);

/* End: full rectangle */
clip-path: polygon(0 0, 100% 0, 100% 100%, 0 100%);
```

The polygon's four points define the visible area. Animating the second and third points from `0` to `100%` creates a left-to-right diagonal wipe.

### Circle reveal using `circle()`

```css
/* Start: zero radius */
clip-path: circle(0% at 50% 50%);

/* End: covers entire element */
clip-path: circle(75% at 50% 50%);
```

75% radius covers a 16:9 image fully. For square images, 71% is sufficient. For full coverage regardless of aspect ratio, use `circle(100% at 50% 50%)`.

### Custom center point for circle reveal
```css
/* Reveal from top-left corner */
clip-path: circle(0% at 0% 0%);
/* to */
clip-path: circle(150% at 0% 0%);
```

The larger radius (150%) ensures the circle covers the entire image even from a corner origin.

### Performance note
`clip-path` is compositor-animated in all modern browsers. It does not trigger layout or paint. Safe to animate at 60fps.

## Stagger delay calculator

```js
function computeStaggerDelay(itemCount, totalDuration = 800) {
  // Distribute delays so the last item starts at 60% of total duration
  // This means items overlap substantially, reading as a cascade not a queue
  const lastStart = totalDuration * 0.6;
  return itemCount > 1 ? lastStart / (itemCount - 1) : 0;
}

// Example: 4 items, 800ms total
// delay per item = 480 / 3 = 160ms
// Item 0: 0ms, Item 1: 160ms, Item 2: 320ms, Item 3: 480ms
// All finish by ~480 + 800 = 1280ms, but the cascade reads within the first 480ms
```

## Image format decision tree

```
Is it a photograph?
  ├── Yes: AVIF (with WebP fallback)
  │     Quality: 75-85%
  │     Max width: 2x display width
  │     File size target: < 150 KB for grid items, < 250 KB for hero/feature
  │
  └── No (illustration, graphic):
        Use PNG or SVG depending on complexity
```

### AVIF `<picture>` pattern
```html
<picture>
  <source srcset="/assets/photo.avif" type="image/avif" />
  <source srcset="/assets/photo.webp" type="image/webp" />
  <img src="/assets/photo.jpg" alt="..." width="1200" height="800" loading="lazy" />
</picture>
```

## Crossfade section math

For N images in the crossfade section:

```
Section height = N * scrollBudgetPerImage (vh)
Active image index = floor(scrollProgress * N)
```

| Images | Section height | Scroll per image |
|---|---|---|
| 3 | 300-400vh | 100-133vh |
| 4 | 400-500vh | 100-125vh |
| 5 | 500-600vh | 100-120vh |

Keep scroll-per-image between 80vh and 150vh. Below 80vh, the user does not have time to absorb the image. Above 150vh, they wonder if the page is stuck.

## Grid layout variants

### 2-column editorial
```css
.gallery-grid {
  grid-template-columns: 1fr 1fr;
  gap: 24px;
}
/* Wide items span both columns */
.grid-item--wide { grid-column: span 2; }
```

### 3-column magazine
```css
.gallery-grid {
  grid-template-columns: repeat(3, 1fr);
  gap: 24px;
}
.grid-item--wide { grid-column: span 2; }
.grid-item--full { grid-column: 1 / -1; }
```

### Asymmetric (1fr 2fr)
```css
.gallery-grid {
  grid-template-columns: 1fr 2fr;
  gap: 24px;
}
/* Alternate rows: swap the ratio */
.gallery-grid > :nth-child(even) { grid-column: 1; }
```

## Reveal type assignment strategy

For a gallery of N images, assign reveals to avoid repetition and create rhythm:

```js
const REVEAL_SEQUENCE = [
  'wipe-up', 'scale-up', 'wipe-left',
  'stagger', // group of 3
  'parallax', 'circle', 'wipe-right',
  'wipe-diagonal',
];

function assignReveals(items) {
  return items.map((item, i) => {
    return REVEAL_SEQUENCE[i % REVEAL_SEQUENCE.length];
  });
}
```

The sequence ensures no two adjacent images share a reveal. The stagger type is used for grouped items.

## Troubleshooting

### Clip-path reveal shows a white flash on start
**Cause:** The image is not loaded when the clip-path animation begins. The clip reveals a blank white box.
**Fix:** Ensure images are decoded before the ScrollTrigger fires. Use `img.decode().then(...)` or check `img.complete` before enabling the trigger.

### Parallax image shows white edges
**Cause:** The image is at 1:1 scale and the parallax `translateY` moves it beyond its container bounds.
**Fix:** Scale the image to 1.15 (15% oversized) and set `overflow: hidden` on the container. The extra scale provides bleed room.

### Stagger group triggers too early
**Cause:** The group's ScrollTrigger fires when the top of the group enters the viewport, but the group is tall and the first items are already past the viewport.
**Fix:** Use `start: 'top 80%'` on the group trigger. This fires when 20% of the group is visible, which aligns better with the first item being in view.

### Crossfade section "sticks" on mobile Safari
**Cause:** `position: sticky` inside a scroll container has known bugs in older Safari versions.
**Fix:** On mobile, disable sticky and show images as a static stack. Use the reduced-motion CSS path.

### Images load in wrong order (feature section shows blank during crossfade)
**Cause:** Feature images are `loading="lazy"` and not decoded when the user scrolls to the crossfade section.
**Fix:** Set feature images to `loading="eager"` since they share a viewport and must all be ready.
