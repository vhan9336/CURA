---
name: theme-switcher
description: Clean light and dark mode built on semantic surface and text tokens, with no flash on load. Use when adding a theme or when dark mode looks like an inverted mistake.
---

# Theme switcher

Themes swap token values. Components never know which theme is on.

## Rules

1. **Semantic tokens only.** `--panel`, `--panel-2`, `--text`, `--muted`, `--line`. Never `--white` or `--black`.
2. **Class on `<html>`:** `html.dark`. Set it before first paint with an inline script so there is no flash:
   ```html
   <script>
     const saved = localStorage.getItem('theme');
     const dark = saved ? saved === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
     document.documentElement.classList.toggle('dark', dark);
   </script>
   ```
3. **Set `color-scheme`** so scrollbars and form controls follow: `:root { color-scheme: light }`, `html.dark { color-scheme: dark }`.
4. **Dark is not inverted light.** Off-black `#131314`, off-white `#F6F3EC`. Reduce contrast on borders, not on body text.
5. **Keep accent hue, adjust lightness.** The same coral reads hotter on dark, so drop its saturation a little.
6. **Shadows get darker, not lighter.** On dark, use black at higher alpha, plus a 1px hairline border for the edge.
7. **The toggle is a button** with `aria-pressed` and a label that says what it does: "Switch to dark mode".
8. **Test both themes** on: cards, inputs, disabled buttons, code blocks, badges, empty states.

## Example

```css
:root {
  --panel: 253 252 249;
  --text: 30 29 26;
  --line: 213 208 197;
}
html.dark {
  color-scheme: dark;
  --panel: 28 28 30;
  --text: 246 243 236;
  --line: 62 61 58;
}
```

## Check

Reload in dark mode. There must be no white flash, and every panel edge must stay visible.
