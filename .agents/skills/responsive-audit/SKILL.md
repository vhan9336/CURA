---
name: responsive-audit
description: Final checklist for layout integrity at mobile, tablet and desktop widths. Use before shipping any page or component change.
---

# Responsive audit

Nothing ships until the three widths agree.

## Rules

1. **Widths: 320, 375, 768, 1024, 1440.** All five, every time.
2. **No horizontal scroll.** `document.documentElement.scrollWidth === clientWidth` at each width.
3. **No clipped text.** Headings wrap, they do not overflow, and no `overflow: hidden` hides a word.
4. **Tap targets at least 44×44px** and at least 8px apart on touch widths.
5. **Grids collapse in one step**, no half-broken intermediate column counts.
6. **Sticky elements do not cover content** on short screens (no 100vh hero on a phone with a toolbar).
7. **Long strings:** a 60-character course title, a long email, a URL. Test with the worst case.
8. **Keyboard and zoom:** at 200% zoom, the layout still reads in one column.
9. **Both themes at each width.** Dark mode often hides a missing border.
10. **Report what you checked.** A width you did not look at is unverified, and say so.

## Checklist

```
[ ] 320  no overflow, text wraps
[ ] 375  no overflow, tap targets ok
[ ] 768  grid step looks intentional
[ ] 1024 sidebar/header behave
[ ] 1440 container centred, no lonely column
[ ] keyboard pass, focus visible
[ ] dark and light pass
[ ] 200% zoom pass
```

## Example check

```js
// paste in the console at each width
console.log(document.documentElement.scrollWidth, document.documentElement.clientWidth);
```

A mismatch means an element is too wide. Find it with:

```js
[...document.querySelectorAll('*')].filter((el) => el.getBoundingClientRect().right > innerWidth + 1);
```

## Report

State the widths you saw, and name the ones you did not. A guess is not an audit.
