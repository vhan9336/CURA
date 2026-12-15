---
name: asset-standards
description: Crisp inline SVG or Lucide icons, correct image aspect ratios, and no broken URLs. Use when adding icons, images, logos or illustrations.
---

# Asset standards

Every asset either earns its bytes or leaves.

## Rules

1. **Icons come from one set.** Lucide via `lucide-react`, imported by name, sized with a class. Do not mix Lucide with emoji and stock SVGs.
2. **Icons are decoration by default:** `aria-hidden="true"`. An icon-only button needs `aria-label`.
3. **No inline SVG paths in JSX** unless the shape is a custom brand mark. A 40-line path in a component is noise.
4. **Images need `width` and `height`** (or `aspect-ratio`) to reserve space. This prevents layout shift.
5. **`loading="lazy"` and `decoding="async"`** on everything below the fold. The hero image stays eager.
6. **Use the right format:** SVG for marks and diagrams, WebP or AVIF for photos, PNG only for transparency that must stay exact.
7. **One aspect ratio per role.** Cards 3/2, avatars 1/1, hero 16/9. No mixed ratios in one grid.
8. **Every URL must resolve.** No `href="#"` placeholders, no dead CDN links, no `src=""`.
9. **Decorative images get `alt=""`.** Informative images get a sentence that says what matters, not "image of robot".
10. **Keep files small.** A raster asset over 300KB needs compression or a different format.

## Example

```tsx
import { Play, Code2 } from 'lucide-react';

<button aria-label="Open the code view" className="btn-glass">
  <Code2 className="h-4 w-4" aria-hidden="true" />
</button>

<img
  src="/img/drivetrain.webp"
  alt="A six wheel drivetrain with the gearbox removed"
  width={960}
  height={640}
  loading="lazy"
  decoding="async"
  className="aspect-[3/2] h-auto w-full rounded-[var(--radius-surface)] object-cover"
/>
```

## Check

Search for `href="#"`, `src=""` and `<img` without `alt`. Then load the page offline to catch remote assets.
