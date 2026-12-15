---
name: typography-hierarchy
description: Rules for expressive font pairings, fluid clamp() sizing, tight headline tracking and readable line lengths. Use when setting up type or when a page feels flat or cramped.
---

# Typography hierarchy

Two roles, clearly apart: a display face for headings, a calm face for reading. A mono face only for code, labels and numbers.

## Rules

1. **Pair on contrast, not similarity.** A tight, heavy display face with a neutral text face. Or a neutral face with a mono label face.
2. **Fluid sizes with `clamp()`.** No fixed h1 that is huge on mobile:
   ```css
   .page-title { font-size: clamp(2.25rem, 1.6rem + 2.6vw, 3.5rem); }
   ```
3. **Tighten big type, loosen small type.** Headings: `letter-spacing: -0.01em` to `-0.02em`, line-height `0.95`–`1.05`. Body: line-height `1.6`–`1.75`.
4. **Line length 60–75ch.** `max-width: 65ch` on any paragraph block. A full-width paragraph is unreadable.
5. **Four sizes are enough.** Display, h2, body, small. A page with nine sizes has no hierarchy.
6. **Weight carries hierarchy too.** Use 600 for section labels instead of a bigger size.
7. **No all-caps body text**, and no caps on more than a label or a short heading.
8. **Never `text-align: justify`.**

## Scale example

| Role | Size | Weight | Tracking |
| --- | --- | --- | --- |
| Display | `clamp(2.5rem, 4vw, 3.75rem)` | 800 | -0.02em |
| Section | 1.75rem | 700 | -0.01em |
| Body | 1rem / 1.7 | 400 | 0 |
| Small | 0.8125rem | 500 | 0.01em |
| Label | 0.6875rem mono | 700 | 0.12em, uppercase |

## Example

```tsx
<h1 className="font-display text-[clamp(2.5rem,4vw,3.75rem)] font-extrabold leading-[0.98] tracking-[-0.02em]">
  Learn by building
</h1>
<p className="mt-4 max-w-[65ch] text-base leading-7 text-forge-muted">
  Short lessons, one task each.
</p>
```

## Check

Read one paragraph on a 375px screen and one on a 1440px screen. If either needs a zoom, the clamp is wrong.
