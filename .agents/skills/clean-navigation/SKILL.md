---
name: clean-navigation
description: Responsive navbar with a working mobile drawer and keyboard access. Use when building a header, a sidebar, or a menu that must work on a phone.
---

# Clean navigation

The header is the first thing a visitor trusts. It must be one line on desktop and one tap on a phone.

## Rules

1. **Landmark it:** `<header>` with `<nav aria-label="Main">`. The current page link gets `aria-current="page"`.
2. **Three zones:** brand, links, actions. `justify-between` with the links centred in a flex row.
3. **Mobile drawer:**
   - Button has `aria-expanded` and `aria-controls`, and an accessible name ("Open menu").
   - The drawer is a `<dialog>` or a panel with `role="dialog"`, `aria-modal="true"`.
   - Escape closes it. The backdrop closes it. Focus returns to the button.
   - Body scroll is locked while it is open.
4. **One active colour.** The current page is a filled or underlined item, not three different treatments.
5. **Keyboard:** every item is focusable, focus is visible, order follows the visual order.
6. **Sticky header** with a solid background and a hairline bottom border. No shadow over content.
7. **Tap targets at least 44px**, and links never closer than 8px apart.
8. **Skip link** to `#main` as the first focusable element.

## Example

```tsx
<header className="sticky top-0 z-40 border-b border-forge-line bg-forge-panel/95 backdrop-blur">
  <nav aria-label="Main" className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4">
    <a href="/" className="font-display text-lg font-bold">STEMGrow</a>
    <button aria-expanded={open} aria-controls="mobile-menu" onClick={() => setOpen(!open)}>
      {open ? 'Close menu' : 'Open menu'}
    </button>
  </nav>
</header>
```

## Check

Tab through the header with the drawer closed, then open it. Focus must enter the drawer, stay inside, and return to the button on Escape.
