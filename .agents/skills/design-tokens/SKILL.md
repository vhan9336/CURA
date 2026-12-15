---
name: design-tokens
description: Enforces CSS custom properties for colour, spacing, radius and shadow, with semantic names. Use when adding styles, a new component, or a second theme.
---

# Design tokens

One source of truth. A component reads tokens. It never invents a colour.

## Rules

1. **Every colour is a token** in `:root`, stored as space-separated channels: `--forge-line: 213 208 197;`. Then Tailwind or CSS can apply alpha: `rgb(var(--forge-line) / 0.4)`.
2. **Name by role, not by value.** `--forge-panel`, `--forge-muted`, `--forge-cyan`. Never `--light-grey-2`.
3. **One radius scale.** `--radius-small`, `--radius-control`, `--radius-surface`. No `border-radius: 7px` in a component.
4. **One shadow scale.** `--shadow-control`, `--shadow-surface`, `--shadow-lift`. A hover state moves one step up the scale.
5. **Expose tokens to Tailwind** so utilities stay in sync:
   ```js
   colors: { forge: { line: 'rgb(var(--forge-line) / <alpha-value>)' } }
   ```
6. **Themes override tokens only.** `html.dark { --forge-panel: 28 28 30; }`. Never override a component rule per theme.
7. **No magic numbers in JSX.** `p-6`, not `style={{ padding: 23 }}`.

## Example

```css
:root {
  --forge-panel: 253 252 249;
  --forge-line: 213 208 197;
  --radius-control: 8px;
  --radius-surface: 12px;
  --shadow-control: 0 1px 2px rgb(30 29 26 / 0.06);
  --shadow-surface: 0 1px 2px rgb(30 29 26 / 0.05), 0 12px 32px -20px rgb(30 29 26 / 0.35);
}

html.dark {
  --forge-panel: 28 28 30;
  --forge-line: 62 61 58;
}
```

```tsx
<div className="rounded-[var(--radius-surface)] border border-forge-line bg-forge-panel shadow-lg" />
```

## Check

Search the code for `#`, `rgb(` and `px` inside `src/components`. A hit that is not a token file is a bug.
