---
name: modals-drawers
description: Accessible dialogs and drawers that trap focus, close on Escape and return focus. Use when adding a modal, a drawer, a command palette or a mobile menu.
---

# Modals and drawers

A dialog takes over the page. If it does not lock, focus escapes behind it and the page becomes unusable by keyboard.

## Rules

1. **Use the native element** `<dialog>` or a tested primitive (Radix, Headless UI). Do not build focus trapping by hand.
2. **`role="dialog"` and `aria-modal="true"`**, with `aria-labelledby` pointing at the title.
3. **Focus moves in on open**, to the first field or the dialog itself. It returns to the trigger on close.
4. **Escape closes.** The backdrop closes. The close button has an accessible name ("Close dialog").
5. **Lock scroll:** `overflow: hidden` on `<body>`, and restore the exact previous value on close.
6. **Keep the dialog short.** A dialog taller than the viewport needs a scroll area inside it, not a page scroll.
7. **Do not autofocus a destructive button.** Default focus goes to the safe action.
8. **Animate small:** opacity plus 8px of travel, under 260ms. No zoom from 0.5.
9. **Never stack dialogs.** One at a time.

## Example

```tsx
<dialog
  open={open}
  onClose={close}
  aria-modal="true"
  aria-labelledby="dialog-title"
  className="rounded-[var(--radius-surface)] border border-forge-line bg-forge-panel p-6 shadow-xl backdrop:bg-black/60"
  onKeyDown={(e) => e.key === 'Escape' && close()}
>
  <h2 id="dialog-title" className="text-lg font-semibold">Delete this post?</h2>
  <p className="mt-2 text-sm text-forge-muted">This cannot be undone.</p>
  <div className="mt-6 flex justify-end gap-2">
    <button onClick={close} autoFocus className="btn-glass">Keep it</button>
    <button onClick={confirm} className="btn-glass-primary">Delete</button>
  </div>
</dialog>
```

## Check

Open with the keyboard, Tab through, press Escape. Focus must land back on the trigger and the page must scroll again.
