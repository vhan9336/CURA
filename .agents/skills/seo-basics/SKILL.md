---
name: seo-basics
description: Complete head setup with titles, meta descriptions, Open Graph tags and one canonical URL per page. Use when a page is created or a route is renamed.
---

# SEO basics

One page, one subject, one title. Details that search engines and link previews need live in the head.

## Rules

1. **One `h1`**, and it matches the intent of the page. The `<title>` is the promise: `Course name — STEMGrow`.
2. **Title length 50–60 characters.** Description 140–160. Write both for a person, not for a crawler.
3. **Meta description per page**, unique, describing the outcome: "Build a drivetrain in a browser CAD tool. Five lessons, one capstone."
4. **Canonical link** on every route: `<link rel="canonical" href="https://stemgrow.org/learn/catalog/py-core" />`.
5. **Open Graph and Twitter cards:** `og:title`, `og:description`, `og:image` (1200×630), `twitter:card=summary_large_image`.
6. **`<html lang="en">`** and a `<meta name="viewport" content="width=device-width, initial-scale=1">`.
7. **Structured data** where it fits: `Course`, `Article`, `BreadcrumbList`. JSON-LD in the body.
8. **No duplicate routes** serving the same content without a canonical.
9. **Real `robots.txt` and `sitemap.xml`.** Do not block crawlers by accident.
10. **Social image must exist.** A 404 image breaks every share.

## Example

```html
<head>
  <title>Microcontrollers and embedded input and output — STEMGrow</title>
  <meta name="description" content="General purpose pins, pulse width, analog input and three serial buses. Five lessons in a browser lab." />
  <link rel="canonical" href="https://stemgrow.org/learn/catalog/elec-mcu" />
  <meta property="og:title" content="Microcontrollers and embedded input and output" />
  <meta property="og:description" content="Pins, pulse width, analog input, interrupts." />
  <meta property="og:image" content="https://stemgrow.org/og/elec-mcu.png" />
  <meta name="twitter:card" content="summary_large_image" />
</head>
```

## Check

Paste a route into a link-preview tool. The title, description and image must all come from the page, not a fallback.
