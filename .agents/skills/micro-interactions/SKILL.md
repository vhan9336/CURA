---
name: micro-interactions
description: Subtle CSS transitions, hover response, active press states and smooth focus rings. Use when a control feels dead, or when a page feels jumpy.
---

# Micro-interactions

Small, fast, quiet. A control answers the pointer within one frame of noticing.

## Rules

1. **Two durations only:** 120–160ms for colour and shadow, 200–260ms for position. Nothing over 400ms on a hover.
2. **One easing curve:** `cubic-bezier(0.22, 1, 0.36, 1)`. No bounce, no elastic.
3. **Transition named properties**, not `all`. `transition: background-color 140ms, box-shadow 140ms`.
4. **Hover is a hint, not a show.** A softer edge, a slightly darker fill, one shadow step. No scale above 1.02.
5. **Press moves 1px down and removes the shadow.** The click must feel physical.
6. **Focus ring:** `outline: 2px solid accent; outline-offset: 2px`, visible with `:focus-visible` only. An input may also use a 3px alpha ring on focus.
7. **Respect motion preference.** Wrap animations in `@media (prefers-reduced-motion: reduce)` and keep an instant state.
8. **Never animate layout on scroll.** No fade-in-on-enter for content that already exists.

## Example

```css
.button {
  transition: background-color 140ms var(--ease-out), box-shadow 140ms var(--ease-out),
    transform 140ms var(--ease-out);
  box-shadow: var(--shadow-control);
}
.button:hover { background: rgb(var(--forge-panel-2)); box-shadow: var(--shadow-surface); }
.button:active { transform: translateY(1px); box-shadow: none; }
.button:focus-visible { outline: 2px solid rgb(var(--forge-cyan)); outline-offset: 2px; }

@media (prefers-reduced-motion: reduce) {
  .button { transition: none; }
}
```

## Check

Hover a button, tab to it, press it. Each state must look different in a screenshot, and none may move the layout.
