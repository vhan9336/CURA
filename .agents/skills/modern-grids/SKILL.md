---
name: modern-grids
description: Bento and asymmetric grid layouts that hold their shape at every width. Use when a grid looks like a spreadsheet or breaks on a tablet.
---

# Modern grids

A grid organises content by weight. It is not a way to put everything in equal boxes.

## Rules

1. **Vary the spans on purpose.** One tile spans two columns or two rows. Without that, a bento is a table.
2. **Use `auto-fit` with a minimum, then let content fill:** `grid-template-columns: repeat(auto-fit, minmax(260px, 1fr))`.
3. **Never fix the row height.** `grid-auto-rows: minmax(140px, auto)` so text can grow.
4. **Nested grids need `min-w-0`**, or one long word breaks the whole layout.
5. **Gap before border.** Try `gap-4` with no borders first. Add a rule only where two items need separation.
6. **Collapse in one step.** `sm:grid-cols-2 lg:grid-cols-4` with items that span 2 only at `lg`.
7. **Asymmetric editorial split:** `lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]`. `minmax(0,…)` stops overflow.
8. **Equal-height cards need a flex column inside**, with `mt-auto` on the action.

## Example

```tsx
<div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
  <article className="flex flex-col rounded-[var(--radius-surface)] border border-forge-line p-6 sm:col-span-2 lg:row-span-2">
    <p className="eyebrow">Featured</p>
    <h3 className="mt-3 text-2xl font-bold">Core Python and object-oriented code</h3>
    <p className="mt-2 max-w-[40ch] text-sm text-forge-muted">Seven lessons. One program you can run.</p>
    <a className="mt-auto pt-6 text-sm font-semibold">Open course</a>
  </article>
  <article className="rounded-[var(--radius-surface)] border border-forge-line p-6">…</article>
</div>
```

## Check

At 768px, confirm every tile keeps its text inside the border and no tile is taller than its content needs.
