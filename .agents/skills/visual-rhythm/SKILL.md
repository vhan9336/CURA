---
name: visual-rhythm
description: Consistent vertical section padding and container widths so the page breathes evenly. Use when a page feels cramped in places and loose in others.
---

# Visual rhythm

Sections sit on one spacing beat. The eye should not have to re-learn the page.

## Rules

1. **One container:** `max-w-7xl mx-auto px-4 sm:px-6 lg:px-8`. Use `max-w-3xl` for reading pages. Two widths, not five.
2. **One section rhythm:** `py-14 lg:py-20`. Hero may be larger, nothing else.
3. **Space grows with importance.** A heading sits closer to its own paragraph than to the block that follows. `mt-3` inside a block, `mt-10` between blocks.
4. **Use a 4px scale:** 4, 8, 12, 16, 24, 32, 48, 64, 96. No `13px`.
5. **Separate with space before rules.** A divider is the fallback, not the default.
6. **Alternate density, not decoration.** A wide visual, then a narrow paragraph, then a full-width table.
7. **Keep headings aligned to the container**, never indented by a nested padding.
8. **The footer is a section too.** Same padding beat.

## Example

```tsx
<section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8 lg:py-20">
  <p className="eyebrow">Catalog</p>
  <h2 className="mt-3 text-3xl font-bold tracking-[-0.01em]">Courses</h2>
  <p className="mt-3 max-w-[65ch] text-forge-muted">Short courses with one job each.</p>
  <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">…</div>
</section>
```

## Check

Screenshot the page at 25% zoom. The gaps between sections should look equal. The ones that are not equal must earn the difference.
