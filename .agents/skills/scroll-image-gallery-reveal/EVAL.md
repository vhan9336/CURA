---
name: scroll-image-gallery-reveal-eval
description: Use when verifying that scroll-image-gallery-reveal was actually implemented correctly. Adversarial audit, not a summary.
pairs_with: scroll-image-gallery-reveal
---

# Eval: Editorial Image Gallery with Scroll-Choreographed Reveals

## What this audits
The most common failure is a grid of images with identical fade-up animations on every item, no clip-path reveals, no pinned crossfade section, and no act structure. The result is a generic blog image grid with intersection observers, not an editorial gallery with scroll choreography.

## Evidence required
- The built HTML file in a browser at 1440px wide
- Scroll recording showing at least 3 visibly different reveal types across images
- DevTools computed styles showing `clip-path` values on images before and during reveal
- Performance recording during scroll through the grid section
- Lighthouse CLS score (must be 0)
- Mobile viewport (375px) screenshot
- prefers-reduced-motion emulation demonstrating all images visible, no animation

## Automated checks

```js
// Paste in DevTools console with the page loaded

// 1. Multiple reveal types declared
const reveals = document.querySelectorAll('[data-reveal]');
const types = new Set();
reveals.forEach(r => types.add(r.dataset.reveal));
console.assert(types.size >= 3, `FAIL: Only ${types.size} reveal types. Need at least 3 for editorial variety.`);

// 2. No two adjacent items share the same reveal
const gridItems = document.querySelectorAll('.gallery-grid [data-reveal]');
for (let i = 1; i < gridItems.length; i++) {
  const prev = gridItems[i - 1].dataset.reveal;
  const curr = gridItems[i].dataset.reveal;
  console.assert(prev !== curr, `FAIL: Adjacent items ${i-1} and ${i} both use "${curr}" reveal.`);
}

// 3. All images have width and height attributes
const images = document.querySelectorAll('img');
images.forEach((img, i) => {
  console.assert(img.hasAttribute('width') && img.hasAttribute('height'),
    `FAIL: Image ${i} (${img.src.split('/').pop()}) missing width/height attributes. CLS risk.`);
});

// 4. All images have alt text
images.forEach((img, i) => {
  const alt = img.getAttribute('alt');
  console.assert(alt && alt.length > 3, `FAIL: Image ${i} has missing or trivial alt text: "${alt}"`);
});

// 5. Hero image is eager loaded
const heroImg = document.querySelector('.gallery-hero img');
console.assert(heroImg?.loading === 'eager' || !heroImg?.hasAttribute('loading'),
  'FAIL: Hero image is not eager loaded.');

// 6. Below-fold images are lazy loaded
const lazyImages = document.querySelectorAll('.gallery-grid img[loading="lazy"]');
console.assert(lazyImages.length >= 3, `FAIL: Only ${lazyImages.length} lazy images. Most grid images should be lazy.`);

// 7. Feature crossfade section exists with multiple images
const featureImages = document.querySelectorAll('.feature-image');
console.assert(featureImages.length >= 2, `FAIL: Feature crossfade has only ${featureImages.length} images. Need 2+.`);

// 8. Credit line exists
const credit = document.querySelector('.gallery-credit');
console.assert(credit, 'FAIL: No credit/colophon line found.');

// 9. Sections have aria-labels
const sections = document.querySelectorAll('section[aria-label]');
console.assert(sections.length >= 2, `FAIL: Only ${sections.length} sections have aria-label. Need 2+.`);

// 10. Images use figure/figcaption semantics
const figures = document.querySelectorAll('figure');
console.assert(figures.length >= 3, 'FAIL: Fewer than 3 <figure> elements. Use semantic markup.');

console.log('Automated checks complete.');
```

## Manual inspection protocol

1. Scroll through the entire gallery at a natural pace. Count distinct reveal types (clip-path wipe directions, circle reveal, scale, stagger group). FAIL if fewer than 3 visibly different reveal treatments.

2. Check that no two adjacent images in the grid use the same reveal animation. FAIL if consecutive images have identical reveals.

3. Scroll to a stagger group (3+ images that enter together). Verify they enter with cascading delays, not simultaneously. FAIL if all items in the group appear at once.

4. Find the pinned crossfade section. Scroll through it. Verify images dissolve into each other in sequence. FAIL if images swap instantly or the section does not pin.

5. Check caption timing. When an image reveals, its caption should appear shortly after (150-300ms). FAIL if captions appear simultaneously with or before their image.

6. Scroll back up through the gallery. Verify that scrub-driven reveals (parallax, clip-path with scrub) reverse. FAIL if images stay revealed with no reverse behavior where reversal is expected.

7. Run Lighthouse on the page. Check CLS score. FAIL if CLS > 0.1 (images without dimensions cause layout shift).

8. Enable prefers-reduced-motion. Reload. Verify all images are visible, no clip-path animations play, crossfade section is not pinned. FAIL if any image is hidden or any animation plays.

9. Switch to mobile viewport (375px). Verify the grid collapses to single column and the crossfade section shortens. FAIL if images overlap or grid is still multi-column on mobile.

## Scoring rubric

| # | Criterion | Weight | 0 (Fail) | 1 (Partial) | 2 (Pass) |
|---|---|---|---|---|---|
| 1 | Reveal variety | 15 | Same reveal on all images | 2 types | 3+ types, no adjacent repeats |
| 2 | Clip-path reveals | 15 | No clip-path used | Clip-path exists but same direction everywhere | Multiple clip-path directions (wipe-up, wipe-left, circle, diagonal) |
| 3 | Stagger groups | 10 | No stagger group, or items appear simultaneously | Stagger exists but delay too short (<80ms) | Visible cascading delays (120-200ms) across 3+ items |
| 4 | Pinned crossfade | 10 | No pinned section | Section exists but images swap instantly, no crossfade | Smooth crossfade between 3+ images, scroll-driven |
| 5 | Caption timing | 10 | No captions, or captions appear before images | Captions appear with images simultaneously | Captions follow images by 150-300ms |
| 6 | CLS prevention | 10 | CLS > 0.1, images without dimensions | CLS < 0.1 but some images lack w/h | CLS = 0, all images have width/height |
| 7 | Lazy loading | 5 | All images eager, or hero is lazy | Most images lazy but hero also lazy | Hero eager + fetchpriority, grid images lazy |
| 8 | Reduced motion | 10 | Images hidden or animations play | Most visible but crossfade still pins | All visible, no animation, no pin |
| 9 | Mobile layout | 10 | Broken or multi-column on mobile | Single column but images overflow | Clean single column, crossfade shortens |
| 10 | Semantics and a11y | 5 | No alt text, no figure elements | Some alt text, some figures | Full alt text, figure/figcaption, aria-labels |

**Total: 100 points. Ship threshold: 75.**

## Common false passes

1. **"Multiple reveal types" but they are all fade-up with different durations.** Opacity + translateY at 0.6s vs 0.8s vs 1.0s are not different reveal types. Different means structurally different: clip-path vs scale vs stagger.

2. **Clip-path reveal exists but it is CSS transition, not scroll-driven.** The clip-path transitions on a class toggle (`.is-visible`) with a fixed duration. It is not scrub-driven or even scroll-triggered; it fires on page load or on a timer.

3. **Stagger "works" but all items have the same delay.** The `stagger: 0.15` was applied to a single ScrollTrigger that wraps all items, but each item's reveal still fires at the same scroll threshold. The stagger only offsets the animation start time, which is invisible because they all start from the same scroll position.

4. **Crossfade section has opacity transitions but no pin or sticky.** The images crossfade via IntersectionObserver threshold changes, but the section scrolls normally. The user sees a brief glimpse of each image as it passes through the viewport rather than a held crossfade.

5. **Alt text is present but generic.** `alt="Image 1"`, `alt="Photo"`, `alt="Gallery image"`. These are technically non-empty but provide zero information. Alt text must describe the photograph's content.

6. **CLS is 0 in Lighthouse but only because images are display:none initially.** Hidden images do not contribute to CLS, but they also do not reserve layout space. When they become visible (via JS class toggle), the layout shifts. The fix is to use `opacity: 0` and `clip-path`, not `display: none`.

## Required fixes by failure mode

| Failure | Root cause | Fix |
|---|---|---|
| Same reveal everywhere | Missing `data-reveal` variation | Assign different `data-reveal` values per image, alternating types |
| Stagger items appear simultaneously | All items in the group have the same ScrollTrigger trigger point | Use a single group-level trigger with per-item `delay: i * 0.15` inside the callback |
| Crossfade not pinned | Missing sticky/pin on the feature section | Add `position: sticky; top: 0` on `.feature-pinned` with explicit section height |
| CLS from images | Missing width/height attributes | Add `width` and `height` to every `<img>`, matching the source image dimensions |
| Captions before images | Caption and image share the same ScrollTrigger | Give captions a separate trigger with `start: 'top 70%'` (later than image's `top 80%`) |
| Reduced motion still animates | CSS `prefers-reduced-motion` missing or JS does not check | Add CSS block resetting clip-path/transform/opacity, add JS early return |

## Verdict format
```
IMAGE GALLERY AUDIT
Score: XX/100
Threshold: 75

| # | Criterion              | Score | Notes |
|---|------------------------|-------|-------|
| 1 | Reveal variety         | X/15  |       |
| ...                                        |

Blocking issues:
- [list any criterion scoring 0]

Verdict: SHIP / NO SHIP
```
