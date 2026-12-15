---
name: semantic-html
description: Correct landmark structure, heading order and ARIA labels. Use when building page structure or fixing accessibility findings.
---

# Semantic HTML

Use the element that means the thing. ARIA is a patch for what HTML cannot say, not a decoration.

## Rules

1. **One `<main id="main">` per page.** A skip link points at it.
2. **Landmarks:** `<header>`, `<nav aria-label="Main">`, `<main>`, `<aside>`, `<footer>`. Each once, except `nav`.
3. **Headings step down by one.** `h1` once per page, then `h2`, `h3`. Never skip a level to get a size — style instead.
4. **Lists are lists.** Links in a group go in `<ul>` / `<li>`. No `div` soup.
5. **Buttons do things, links go places.** A link that runs JavaScript is a button. A button that navigates is a link.
6. **Sections with a heading** are `<section aria-labelledby="...">`. A section without a heading is a `<div>`.
7. **Labels, `fieldset` and `legend`** group related inputs.
8. **`aria-label` only when there is no visible text.** Otherwise prefer visible text and `aria-describedby`.
9. **Do not put `role="button"` on a `div`.** Use a button.
10. **State goes in attributes:** `aria-expanded`, `aria-current`, `aria-pressed`, `aria-invalid`.

## Example

```tsx
<a href="#main" className="skip-link">Skip to content</a>
<header>
  <nav aria-label="Main">…</nav>
</header>
<main id="main">
  <section aria-labelledby="catalog-title">
    <h1 id="catalog-title">Courses</h1>
    <ul>
      <li><a href="/learn/catalog/py-core" aria-current="page">Core Python</a></li>
    </ul>
  </section>
</main>
<footer>…</footer>
```

## Check

Run a headings outline. It must read as a table of contents, with one `h1` and no skipped levels.
