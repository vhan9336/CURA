---
name: mobile-first-layout
description: Mobile-first CSS Grid and Flexbox rules that prevent horizontal overflow at 375px. Use when building or auditing a page layout.
---

# Mobile-first layout

Write the phone layout first. Add width as a widening, never as a repair.

## Rules

1. **Base styles are the 375px layout.** `sm:`, `md:`, `lg:` only ever add columns.
2. **No fixed widths for layout.** `w-[420px]` breaks at 375px. Use `max-w-` and `w-full`.
3. **One `min-w-0` on every flex child that holds text.** A long word will otherwise push the row wider than the screen.
4. **Grid:** `grid gap-4 sm:grid-cols-2 lg:grid-cols-3`. No `grid-cols-3` at base.
5. **Guard the page:** `html, body { overflow-x: hidden }` is a last resort, not the fix. Find the element that overflows.
6. **Breakpoints in content terms:** 640, 768, 1024, 1280. Never a breakpoint that matches one device.
7. **Type and tap:** body text at least 16px, tap targets at least 44px, no hover-only actions.
8. **Images and code:** `max-w-full h-auto`, and `overflow-x-auto` on `pre`.
9. **Test at 320, 375, 768, 1440.** Check `document.documentElement.scrollWidth === clientWidth`.

## Example

```tsx
<div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
  <div className="min-w-0">
    <h2 className="text-balance">Microcontrollers and embedded input and output</h2>
    <p className="max-w-[65ch]">General purpose pins, pulse width, analog input.</p>
  </div>
  <aside className="min-w-0">…</aside>
</div>
```

## Check

At 375px, scroll sideways. Any movement is a bug, usually a fixed width or a missing `min-w-0`.
