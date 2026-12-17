---
name: scroll-image-gallery-reveal
description: Use when building an editorial image gallery where photographs reveal through scroll-choreographed animations (clip-path wipes, parallax layers, staggered grid entrances, pinned crossfade sequences). Builds the complete act-structured visual narrative.
category: scroll
pairs_with: scroll-image-gallery-reveal-eval
---

# Editorial Image Gallery with Scroll-Choreographed Reveals

## What this builds
A long-form editorial image gallery where photographs are revealed through considered scroll-driven choreography rather than appearing all at once. Each image or image group enters the viewport with a distinct reveal treatment: clip-path wipes, scale transitions, parallax depth offsets, or grid stagger sequences. The gallery reads as a curated visual narrative, not a lazy-loaded grid.

- Multiple reveal treatments across the gallery: no two consecutive images use the same reveal
- Clip-path wipe reveals (directional, circular, diagonal) driven by scroll progress
- Parallax depth offsets between image layers and caption text
- Staggered grid entrances for multi-image groups (2-4 images entering with cascading delays)
- Pinned crossfade sequences where images dissolve into each other during a scroll hold
- Caption reveals timed to follow their parent image by 150-300ms
- Act structure: hero image, editorial grid, feature image (pinned), closing grid
- prefers-reduced-motion: all images visible statically, no clip/transform animations

## When to use / when not to
- Use for portfolio showcases, editorial photo essays, fashion lookbooks, architecture walkthroughs, product photography galleries, or magazine-style visual features.
- Use when the images are high-quality photography that deserves choreographed presentation, not thumbnails or UI screenshots.
- Do NOT use for user-generated content galleries or image grids with 50+ items. This is for curated selections of 8-25 images. Use a masonry grid with simple `scroll-reveal-choreography` for large sets.
- Do NOT use when images are functional (product comparison, documentation screenshots). Editorial reveal choreography on functional images is ornamental friction.
- Do NOT use for horizontal scroll galleries. See `horizontal-scroll-gallery` for that pattern.
- For the underlying reveal patterns, see primitives `scroll-reveal-choreography` and `parallax-depth-systems`. For pinning mechanics, see `sticky-pinning-sequences`.

## Stack decision
| Dependency | Version | Why | Cheaper alternative |
|---|---|---|---|
| GSAP | 3.13+ | ScrollTrigger for per-image triggers, scrub for clip-path wipe, pin for crossfade sequences. | CSS `animation-timeline: view()` handles entrance reveals but cannot pin or scrub clip-path proportionally. |
| ScrollTrigger | (bundled) | Per-image viewport detection, scrub, pin for the crossfade section. | IntersectionObserver for entrances only. Loses scrub and pin. |
| CSS `clip-path` | Native | GPU-composited directional reveals. `inset()`, `circle()`, `polygon()` interpolate smoothly. | `overflow: hidden` with a sliding mask `div`. Works but less precise and harder to animate diagonally. |
| Lenis | 1.1+ | Optional smooth scroll for editorial feel. | Native scroll. |

No image processing library. Images are `<img>` elements with CSS transforms and clip-path.

## Architecture

```
scroll-image-gallery-reveal/
  index.html          -- gallery sections with images, captions, feature pinned section
  styles.css          -- grid layouts, clip-path initial states, responsive, a11y
  gallery.js          -- GSAP ScrollTrigger setup, reveal dispatch, parallax
```

```
Gallery structure (act-based):

  ACT 1: HERO IMAGE
  ┌──────────────────────────────────────────────┐
  │  .gallery-hero                               │
  │  Full-bleed image with clip-path wipe reveal  │
  │  + overlaid headline/caption                  │
  └──────────────────────────────────────────────┘

  ACT 2: EDITORIAL GRID
  ┌──────────────────────────────────────────────┐
  │  .gallery-grid                               │
  │  ┌──────────┐ ┌──────────┐ ┌──────────┐     │
  │  │  img 1   │ │  img 2   │ │  img 3   │     │
  │  │  wipe ←  │ │  scale   │ │  wipe ↑  │     │
  │  └──────────┘ └──────────┘ └──────────┘     │
  │  ┌─────────────────────┐ ┌──────────┐       │
  │  │  img 4 (wide)       │ │  img 5   │       │
  │  │  parallax            │ │  fade    │       │
  │  └─────────────────────┘ └──────────┘       │
  └──────────────────────────────────────────────┘

  ACT 3: FEATURE (PINNED CROSSFADE)
  ┌──────────────────────────────────────────────┐
  │  .gallery-feature (pinned, 300vh scroll)      │
  │  Images crossfade as user scrolls             │
  │  Captions swap per image                      │
  └──────────────────────────────────────────────┘

  ACT 4: CLOSING GRID
  ┌──────────────────────────────────────────────┐
  │  .gallery-closing                            │
  │  Final images with stagger entrance           │
  │  + credits/colophon                           │
  └──────────────────────────────────────────────┘
```

**Lifecycle:**
1. **Parse**: All images render in their containers with clip-path or opacity hiding them. Placeholders (aspect-ratio boxes or blurred thumbnails) prevent CLS.
2. **Lazy load**: Images below the fold use `loading="lazy"`. Above-fold hero uses `loading="eager"` and `fetchpriority="high"`.
3. **Per-image ScrollTrigger**: Each image gets a ScrollTrigger with a reveal animation based on its `data-reveal` attribute.
4. **Parallax**: Select images have depth offsets via ScrollTrigger scrub on `translateY`.
5. **Pinned crossfade**: The feature section pins and crossfades 3-5 images via scroll-scrubbed opacity.
6. **Caption timing**: Captions animate 150-300ms after their parent image.
7. **Teardown**: Kill ScrollTrigger instances.

## Build it: step by step

### Phase 1: HTML structure

```html
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Gallery</title>
  <link rel="stylesheet" href="styles.css">
</head>
<body>
  <!-- ACT 1: Hero image -->
  <section class="gallery-hero" aria-label="Gallery hero">
    <figure class="reveal-image" data-reveal="wipe-up">
      <img src="/assets/hero.avif" alt="Mountain landscape at golden hour"
           loading="eager" fetchpriority="high" width="1920" height="1080" />
      <figcaption class="reveal-caption">
        <span class="caption-location">Patagonia, Argentina</span>
        <span class="caption-detail">Torres del Paine at dawn</span>
      </figcaption>
    </figure>
  </section>

  <!-- ACT 2: Editorial grid -->
  <section class="gallery-grid" aria-label="Photo gallery">
    <figure class="reveal-image grid-item grid-item--wide" data-reveal="wipe-left">
      <img src="/assets/01.avif" alt="..." loading="lazy" width="1200" height="800" />
      <figcaption class="reveal-caption">Caption text</figcaption>
    </figure>

    <figure class="reveal-image grid-item" data-reveal="scale-up">
      <img src="/assets/02.avif" alt="..." loading="lazy" width="800" height="1000" />
      <figcaption class="reveal-caption">Caption text</figcaption>
    </figure>

    <figure class="reveal-image grid-item" data-reveal="wipe-right">
      <img src="/assets/03.avif" alt="..." loading="lazy" width="800" height="600" />
      <figcaption class="reveal-caption">Caption text</figcaption>
    </figure>

    <div class="grid-group" data-reveal="stagger">
      <figure class="reveal-image grid-item">
        <img src="/assets/04.avif" alt="..." loading="lazy" width="600" height="800" />
      </figure>
      <figure class="reveal-image grid-item">
        <img src="/assets/05.avif" alt="..." loading="lazy" width="600" height="800" />
      </figure>
      <figure class="reveal-image grid-item">
        <img src="/assets/06.avif" alt="..." loading="lazy" width="600" height="800" />
      </figure>
    </div>

    <figure class="reveal-image grid-item grid-item--full" data-reveal="parallax">
      <img src="/assets/07.avif" alt="..." loading="lazy" width="1920" height="800" />
      <figcaption class="reveal-caption">Caption text</figcaption>
    </figure>
  </section>

  <!-- ACT 3: Feature pinned crossfade -->
  <section class="gallery-feature" id="gallery-feature" aria-label="Featured images">
    <div class="feature-pinned">
      <div class="feature-image is-active" data-index="0">
        <img src="/assets/feature-01.avif" alt="..." width="1440" height="960" />
        <figcaption class="feature-caption">First feature caption</figcaption>
      </div>
      <div class="feature-image" data-index="1">
        <img src="/assets/feature-02.avif" alt="..." width="1440" height="960" />
        <figcaption class="feature-caption">Second feature caption</figcaption>
      </div>
      <div class="feature-image" data-index="2">
        <img src="/assets/feature-03.avif" alt="..." width="1440" height="960" />
        <figcaption class="feature-caption">Third feature caption</figcaption>
      </div>
    </div>
  </section>

  <!-- ACT 4: Closing grid -->
  <section class="gallery-closing" aria-label="Closing gallery">
    <div class="closing-grid" data-reveal="stagger">
      <figure class="reveal-image">
        <img src="/assets/close-01.avif" alt="..." loading="lazy" width="600" height="800" />
      </figure>
      <figure class="reveal-image">
        <img src="/assets/close-02.avif" alt="..." loading="lazy" width="600" height="800" />
      </figure>
      <figure class="reveal-image">
        <img src="/assets/close-03.avif" alt="..." loading="lazy" width="600" height="800" />
      </figure>
      <figure class="reveal-image">
        <img src="/assets/close-04.avif" alt="..." loading="lazy" width="600" height="800" />
      </figure>
    </div>
    <p class="gallery-credit">Photography by [Photographer]. All rights reserved.</p>
  </section>

  <script type="module" src="gallery.js"></script>
</body>
</html>
```

### Phase 2: CSS with clip-path initial states

```css
*, *::before, *::after { margin: 0; padding: 0; box-sizing: border-box; }

body {
  font-family: system-ui, -apple-system, sans-serif;
  background: #0a0a0a;
  color: #e0e0e0;
}

/* ── Hero ────────────────────────────────────── */
.gallery-hero {
  height: 100vh;
  overflow: hidden;
}

.gallery-hero .reveal-image {
  height: 100%;
}

.gallery-hero img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

/* ── Reveal image containers ─────────────────── */
.reveal-image {
  position: relative;
  overflow: hidden;
}

.reveal-image img {
  display: block;
  width: 100%;
  height: auto;
}

/* ── Clip-path initial states ────────────────── */
[data-reveal="wipe-up"] img {
  clip-path: inset(100% 0 0 0);
}

[data-reveal="wipe-down"] img {
  clip-path: inset(0 0 100% 0);
}

[data-reveal="wipe-left"] img {
  clip-path: inset(0 100% 0 0);
}

[data-reveal="wipe-right"] img {
  clip-path: inset(0 0 0 100%);
}

[data-reveal="wipe-diagonal"] img {
  clip-path: polygon(0 0, 0 0, 0 0, 0 0);
}

[data-reveal="circle"] img {
  clip-path: circle(0% at 50% 50%);
}

[data-reveal="scale-up"] {
  transform: scale(0.85);
  opacity: 0;
}

[data-reveal="parallax"] img {
  transform: scale(1.15);
}

/* ── Revealed states (for CSS fallback) ──────── */
.reveal-image.is-revealed img {
  clip-path: inset(0 0 0 0) !important;
}

.reveal-image.is-revealed {
  transform: none !important;
  opacity: 1 !important;
}

/* ── Captions ────────────────────────────────── */
.reveal-caption {
  padding: 12px 0;
  font-size: 0.875rem;
  color: rgba(255, 255, 255, 0.5);
  opacity: 0;
  transform: translateY(12px);
  display: flex;
  justify-content: space-between;
}

.caption-location {
  font-weight: 500;
  color: rgba(255, 255, 255, 0.7);
}

.caption-detail {
  font-style: italic;
}

/* ── Editorial grid ──────────────────────────── */
.gallery-grid {
  max-width: 1400px;
  margin: 0 auto;
  padding: 120px 24px;
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 24px;
}

.grid-item--wide {
  grid-column: span 2;
}

.grid-item--full {
  grid-column: 1 / -1;
}

.grid-group {
  grid-column: 1 / -1;
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 24px;
}

/* ── Feature pinned crossfade ────────────────── */
.gallery-feature {
  height: 400vh; /* scroll budget for crossfade */
  position: relative;
}

.feature-pinned {
  position: sticky;
  top: 0;
  height: 100vh;
  overflow: hidden;
}

.feature-image {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  opacity: 0;
  transition: opacity 0.6s ease;
}

.feature-image.is-active {
  opacity: 1;
}

.feature-image img {
  width: 85%;
  max-width: 1200px;
  height: auto;
  object-fit: cover;
}

.feature-caption {
  position: absolute;
  bottom: 48px;
  left: 50%;
  transform: translateX(-50%);
  font-size: 1rem;
  color: rgba(255, 255, 255, 0.6);
  text-align: center;
}

/* ── Closing grid ────────────────────────────── */
.gallery-closing {
  max-width: 1200px;
  margin: 0 auto;
  padding: 80px 24px 120px;
}

.closing-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 24px;
}

.gallery-credit {
  text-align: center;
  padding: 60px 0;
  font-size: 0.875rem;
  color: rgba(255, 255, 255, 0.3);
}

/* ── Responsive ──────────────────────────────── */
@media (max-width: 768px) {
  .gallery-grid {
    grid-template-columns: 1fr;
    padding: 60px 16px;
  }

  .grid-item--wide {
    grid-column: span 1;
  }

  .grid-group {
    grid-template-columns: 1fr;
  }

  .closing-grid {
    grid-template-columns: 1fr;
  }

  .feature-image img {
    width: 100%;
  }

  .gallery-feature {
    height: 300vh;
  }
}

/* ── Reduced motion ──────────────────────────── */
@media (prefers-reduced-motion: reduce) {
  [data-reveal] img {
    clip-path: none !important;
    transform: none !important;
  }

  [data-reveal] {
    opacity: 1 !important;
    transform: none !important;
  }

  .reveal-caption {
    opacity: 1 !important;
    transform: none !important;
  }

  .feature-image {
    position: relative !important;
    opacity: 1 !important;
    transition: none !important;
  }

  .gallery-feature {
    height: auto !important;
  }

  .feature-pinned {
    position: relative !important;
    height: auto !important;
  }
}
```

### Phase 3: Reveal animation dispatch

```js
// gallery.js
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);

const REDUCED = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const REVEAL_CONFIGS = {
  'wipe-up': {
    from: { clipPath: 'inset(100% 0 0 0)' },
    to: { clipPath: 'inset(0% 0 0 0)' },
    target: 'img',
  },
  'wipe-down': {
    from: { clipPath: 'inset(0 0 100% 0)' },
    to: { clipPath: 'inset(0 0 0% 0)' },
    target: 'img',
  },
  'wipe-left': {
    from: { clipPath: 'inset(0 100% 0 0)' },
    to: { clipPath: 'inset(0 0% 0 0)' },
    target: 'img',
  },
  'wipe-right': {
    from: { clipPath: 'inset(0 0 0 100%)' },
    to: { clipPath: 'inset(0 0 0 0%)' },
    target: 'img',
  },
  'wipe-diagonal': {
    from: { clipPath: 'polygon(0 0, 0 0, 0 100%, 0 100%)' },
    to: { clipPath: 'polygon(0 0, 100% 0, 100% 100%, 0 100%)' },
    target: 'img',
  },
  'circle': {
    from: { clipPath: 'circle(0% at 50% 50%)' },
    to: { clipPath: 'circle(75% at 50% 50%)' },
    target: 'img',
  },
  'scale-up': {
    from: { scale: 0.85, opacity: 0 },
    to: { scale: 1, opacity: 1 },
    target: 'self',
  },
  'parallax': {
    from: { yPercent: 15, opacity: 0 },
    to: { yPercent: 0, opacity: 1 },
    target: 'self',
    scrub: true,
  },
};

function initReveals() {
  if (REDUCED) {
    // Show everything immediately
    document.querySelectorAll('.reveal-image').forEach((el) => {
      el.classList.add('is-revealed');
    });
    document.querySelectorAll('.reveal-caption').forEach((el) => {
      el.style.opacity = '1';
      el.style.transform = 'none';
    });
    return;
  }

  // ── Individual image reveals ─────────────────
  document.querySelectorAll('[data-reveal]').forEach((el) => {
    const revealType = el.dataset.reveal;

    if (revealType === 'stagger') {
      initStaggerReveal(el);
      return;
    }

    const config = REVEAL_CONFIGS[revealType];
    if (!config) return;

    const target = config.target === 'img' ? el.querySelector('img') : el;
    if (!target) return;

    if (config.scrub) {
      // Scrub-driven (parallax)
      gsap.fromTo(target, config.from, {
        ...config.to,
        scrollTrigger: {
          trigger: el,
          start: 'top 90%',
          end: 'bottom 10%',
          scrub: 0.5,
        },
      });
    } else {
      // Threshold-triggered
      gsap.fromTo(target, config.from, {
        ...config.to,
        duration: 1.2,
        ease: 'power3.out',
        scrollTrigger: {
          trigger: el,
          start: 'top 80%',
          toggleActions: 'play none none reset',
        },
      });
    }

    // Caption reveal (follows image by 200ms)
    const caption = el.querySelector('.reveal-caption');
    if (caption) {
      gsap.to(caption, {
        opacity: 1,
        y: 0,
        duration: 0.6,
        ease: 'power2.out',
        scrollTrigger: {
          trigger: el,
          start: 'top 70%',
          toggleActions: 'play none none reset',
        },
      });
    }
  });
}

function initStaggerReveal(group) {
  const items = group.querySelectorAll('.reveal-image');
  if (!items.length) return;

  items.forEach((item) => {
    const img = item.querySelector('img');
    if (img) {
      gsap.set(img, { clipPath: 'inset(100% 0 0 0)' });
    }
  });

  ScrollTrigger.create({
    trigger: group,
    start: 'top 80%',
    onEnter: () => {
      items.forEach((item, i) => {
        const img = item.querySelector('img');
        if (!img) return;
        gsap.to(img, {
          clipPath: 'inset(0% 0 0 0)',
          duration: 1.0,
          delay: i * 0.15,
          ease: 'power3.out',
        });
      });
    },
    once: true,
  });
}
```

### Phase 4: Pinned crossfade section

```js
function initFeatureCrossfade() {
  const section = document.getElementById('gallery-feature');
  if (!section) return;

  const images = section.querySelectorAll('.feature-image');
  if (images.length < 2) return;

  if (REDUCED) {
    // Show all images stacked, no pin
    images.forEach((img) => {
      img.style.opacity = '1';
      img.style.position = 'relative';
    });
    return;
  }

  const totalImages = images.length;

  ScrollTrigger.create({
    trigger: section,
    start: 'top top',
    end: 'bottom bottom',
    scrub: 0.3,
    onUpdate: (self) => {
      const progress = self.progress;
      const activeIndex = Math.min(
        totalImages - 1,
        Math.floor(progress * totalImages)
      );

      images.forEach((img, i) => {
        img.classList.toggle('is-active', i === activeIndex);
      });
    },
  });
}
```

### Phase 5: Parallax depth on select images

```js
function initParallax() {
  if (REDUCED) return;

  // Images with scale(1.15) get a subtle parallax pan
  document.querySelectorAll('[data-reveal="parallax"] img').forEach((img) => {
    gsap.to(img, {
      yPercent: -8,
      ease: 'none',
      scrollTrigger: {
        trigger: img.closest('.reveal-image'),
        start: 'top bottom',
        end: 'bottom top',
        scrub: true,
      },
    });
  });
}
```

### Phase 6: Image preloading strategy

```js
function initPreloading() {
  // Hero image: eager (handled by HTML attributes)
  // First 3 grid images: preload via JS for smooth first scroll
  const firstBatch = document.querySelectorAll(
    '.gallery-grid .reveal-image:nth-child(-n+3) img[loading="lazy"]'
  );

  firstBatch.forEach((img) => {
    // Override lazy loading for the first visible batch
    img.loading = 'eager';
  });

  // Feature crossfade images: preload all (they share viewport)
  document.querySelectorAll('.feature-image img').forEach((img) => {
    img.loading = 'eager';
    img.decoding = 'async';
  });
}
```

### Phase 7: Full initialization

```js
function init() {
  initPreloading();
  initReveals();
  initFeatureCrossfade();
  initParallax();
}

document.fonts.ready.then(init);
```

## The full reference implementation

Combine Phases 1-7. The key decisions:

1. **Reveal type is declared per image via `data-reveal` attributes.** The JS reads the attribute and dispatches to the correct animation config. Adding a new reveal type requires only adding a new entry to `REVEAL_CONFIGS`.

2. **Stagger groups wrap multiple images in a `div[data-reveal="stagger"]`.** This fires a single ScrollTrigger that staggers all child images with cascading delays.

3. **The pinned crossfade section uses scroll progress to swap active image.** It does not pin via GSAP (which would add a spacer). Instead, the section has an explicit `height: 400vh` and the pinned content uses `position: sticky`. The crossfade is driven by a scrub ScrollTrigger reading progress through the section.

4. **Parallax images have `transform: scale(1.15)` and `overflow: hidden` on the container.** The extra scale prevents white edges from showing during the vertical parallax pan.

## Tuning the feel

| Parameter | Value | Why |
|---|---|---|
| Clip-path wipe duration | 1.2s (via toggleActions, not scrub) | Slow enough to read as cinematic reveal, fast enough to not feel sluggish. 0.8s is too fast for large images. |
| Clip-path easing | `power3.out` | Strong deceleration makes the reveal feel like it is "arriving." Linear feels mechanical. |
| Stagger delay per item | 150ms | Reads as a cascade. 100ms is too tight (feels simultaneous). 250ms makes a 4-image group feel slow. |
| Caption follow delay | 200ms after image trigger | Caption enters after the image is substantially revealed. Too early (50ms) and they compete. Too late (500ms) and they disconnect. |
| Caption translateY | 12px | Subtle upward drift. 24px+ is too dramatic for small text. |
| Scale-up from value | 0.85 | 15% scale increase is visible but not dramatic. 0.7 feels like zooming; 0.95 is invisible. |
| Parallax yPercent range | 15% to 0% (or to -8%) | Total travel of ~23% of image height. Enough to see depth, not enough to show image edges (the 1.15 scale covers it). |
| Feature crossfade scrub | `scrub: 0.3` | Tight smoothing for responsive image swaps. 0.5+ feels laggy for crossfade. |
| Feature section scroll budget | 400vh for 3 images | ~133vh per image. Enough scroll to see each image comfortably. |
| Grid gap | 24px | Standard editorial spacing. 8-12px is too tight, 40px+ fragments the grid. |

## Variants

### 1. Light theme editorial
Swap the dark background (#0a0a0a) for a cream/white (#f5f3ef). Captions become dark text. Clip-path wipe reveals from a white mask instead of black. Works better for wedding photography, lifestyle, interior design.

### 2. Masonry grid with scroll reveals
Replace the CSS Grid layout with a masonry layout (CSS `masonry-auto-flow` or a JS masonry library). Each item still gets a scroll reveal but the layout is organic rather than geometric.

### 3. Full-bleed sequence (no grid)
Every image is full-viewport, one after another. Each transitions via a different reveal (wipe, circle, scale). No grid at all. Good for linear narratives (a day in the life, a journey from start to finish).

### 4. Split-screen comparison
Each grid pair shows before/after images with a draggable slider or scroll-driven reveal that wipes from the "before" to the "after." Uses clip-path on the overlaid image.

### 5. Captionless minimal
Remove all captions. Images speak for themselves. The reveal choreography is the only editorial voice. Works for abstract photography, art portfolios.

## Performance budget

| Target | Threshold | Lever |
|---|---|---|
| LCP | < 2.5s | Hero image must be `loading="eager"` with `fetchpriority="high"`. AVIF format, < 200 KB for the hero. |
| CLS | 0 | Every `<img>` has `width` and `height` attributes. Container uses `aspect-ratio` or explicit dimensions. |
| Image payload (total) | < 5 MB for 15 images | AVIF at 80% quality, resize to 2x display max (e.g., 2400px wide for a 1200px container). |
| Frame time during reveals | < 16ms | `clip-path` and `transform` are compositor-animated. No paint-triggering properties. |
| Bundle (JS) | < 35 KB gzipped | GSAP + ScrollTrigger only. |
| Lazy loading | All images below fold | Prevents unnecessary payload. `loading="lazy"` on every `<img>` except the hero. |

## Accessibility

### prefers-reduced-motion
All clip-path, transform, and opacity animations are disabled. Images show at full visibility. The pinned crossfade section becomes a static stack of images (no pin, no crossfade). See CSS reduced-motion block.

### Screen reader
- Every `<img>` has a descriptive `alt` attribute. The alt text describes what is in the photograph, not the reveal animation.
- `<figure>` and `<figcaption>` provide semantic grouping of image and caption.
- Gallery sections have `aria-label` describing the content ("Photo gallery," "Featured images").
- Decorative images (if any) have `alt=""`.

### Keyboard
No custom keyboard handling. The gallery is a passive scroll experience. If a lightbox is added for image enlargement, it needs proper focus trapping and Escape to close.

### Honest cost
Users who cannot perceive the reveal animations see every image at full visibility in a well-structured grid. The content is identical; only the choreography is lost. The editorial voice shifts from "curated reveal" to "curated grid," which is still a valid experience.

## Anti-slop rules
1. DO NOT use the same reveal animation for every image. If all 15 images fade up with identical timing, it is `scroll-reveal-choreography` on a grid, not an editorial gallery. Vary the reveal: alternate wipe directions, mix clip-path with scale, use stagger groups.
2. DO NOT reveal images simultaneously. If three images in a row all trigger at the same scroll position, the stagger is lost. Each image should have at least 40px of scroll offset from its neighbors before triggering.
3. DO NOT use heavy easing (elastic, bounce) on image reveals. Photographs are not UI elements. `power3.out` or `power2.out` is the ceiling. Elastic makes images wobble.
4. DO NOT skip aspect-ratio containers. Images without `width`/`height` or `aspect-ratio` on their container cause CLS as they load. This is a hard fail for editorial galleries.
5. DO NOT use `clip-path: inset()` reveals with border-radius on the image. The clip-path overrides visible border-radius during the animation, creating a visual snap when it completes. Remove border-radius on clipped images.
6. DO NOT animate `clip-path` with `scrub: true` globally. Scrub-driven clip-path works for the hero or a single feature image. For a grid of 15 images, use threshold-triggered reveals (`toggleActions`) instead. Scrubbing 15 clip-paths simultaneously creates a mess.
7. DO NOT place captions inside the clipped area. If the caption is a child of the image wrapper and the wrapper has `overflow: hidden`, the caption clip-reveals simultaneously with the image instead of following it. Captions must be outside the overflow container.
8. DO NOT load all images eagerly. Only the hero and first batch (3-4 images) should be eager. Everything else is `loading="lazy"`. A 25-image gallery loaded eagerly is a 10 MB initial payload.
9. DO NOT use auto-playing video as a "gallery image." This is an image gallery. Videos go in a video section. A looping video among static photographs breaks the pacing contract.
10. DO NOT forget the credit line. Professional photography requires attribution. The credit/colophon at the bottom is not optional.

## Integration notes
- **`scroll-reveal-choreography`**: The individual reveal animations (fade, scale, clip) reuse the same patterns. If the page has global reveals from this primitive, scope the gallery's ScrollTrigger instances to `.gallery-grid, .gallery-hero, .gallery-closing` to avoid double-triggering.
- **`parallax-depth-systems`**: The parallax variant uses the same `yPercent` + `scale` pattern with `overflow: hidden`. See the primitive for the depth-ratio calculator if you want principled parallax multipliers instead of hardcoded values.
- **`sticky-pinning-sequences`**: The crossfade section uses CSS `position: sticky`, not GSAP pin. This avoids pin-spacer issues. If GSAP pin is used instead, ensure `pinSpacing: false` since the section already has an explicit height.
- **`horizontal-scroll-gallery`**: A horizontal gallery within the vertical editorial flow. These two can coexist but should not be adjacent (the shift from vertical to horizontal scroll requires a clear visual break).
- **`image-sequence-scrubbing`**: For a scrubbed product-reveal within the gallery (a single product image that rotates via frame sequence), see this primitive. It is a different technique from the crossfade approach in this toolkit.
- **Known conflict**: `lenis-smooth-scroll` with `smoothTouch: true` can interfere with the crossfade section's sticky positioning on iOS Safari. Keep `smoothTouch: false`.

## Ship checklist
- [ ] At least 3 different reveal types used across the gallery
- [ ] No two adjacent images use the same reveal animation
- [ ] Stagger groups reveal children with cascading delays (150ms per item)
- [ ] Captions follow their parent image reveal by 150-300ms
- [ ] Hero image loads eagerly with `fetchpriority="high"`
- [ ] All other images use `loading="lazy"`
- [ ] Every `<img>` has `width`, `height`, and descriptive `alt`
- [ ] Pinned crossfade section crossfades between 3+ images on scroll
- [ ] prefers-reduced-motion shows all images, no animation, no pin
- [ ] Mobile layout stacks to single column, crossfade section shortens
- [ ] No CLS: all image containers have aspect-ratio or explicit dimensions
- [ ] Credit/colophon line is present at the end
- [ ] Dark/light theme is internally consistent (no mixed backgrounds)
- [ ] Scrub-driven reveals reverse cleanly on scroll-up
