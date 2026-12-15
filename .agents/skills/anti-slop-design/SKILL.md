---
name: anti-slop-design
description: Bans generic AI design clichés (purple gradients, three icon cards, buzzword copy) in favour of intentional, editorial layouts. Use when starting a page, or when a design looks like every other AI site.
---

# Anti-slop design

A page is not a template. Every block earns its place by carrying content a person needs.

## Ban these

- **Purple, indigo and violet gradients.** Especially `from-purple-500 to-pink-500`, and any gradient behind a headline. Pick two brand colours and hold them.
- **Three equal icon cards in a row.** Icon, title, one line of filler. If the section has three items, vary the size and let one lead.
- **Emoji as icons.** No 🚀 ✨ 🎯 in a heading or a benefit list.
- **Buzzword copy.** "Seamlessly", "supercharge", "unleash", "next-gen", "revolutionise", "empower", "cutting-edge". Replace with the thing the user does.
- **Hero with a gradient blob behind a phone mockup** and a small "trusted by" row that names no one.
- **Centred everything.** A full page of centred text has no left edge to read from.
- **Cards inside cards inside cards.** One surface level per idea.
- **Dark mode that is pure black with pure white text.** Use `#131314` and `#F6F3EC`-type values.

## Do these

- **Lead with one real artefact:** a live demo, a sample of the output, a code block, a screenshot of the actual product.
- **Asymmetric layout.** A 5/7 split beats 6/6. One column at 60–70ch of text beside a wide visual.
- **Specific copy.** Say "Run Python in this window. No install." not "A powerful learning platform."
- **One accent colour.** It marks the primary action and nothing else.
- **Numbers from the product.** "40 courses, 206 lessons" beats "endless learning opportunities".

## Test before shipping

Ask of every section: could this exact block appear on a stranger's site? If yes, rewrite it or delete it.

## Example

```html
<!-- slop -->
<section class="text-center py-24 bg-gradient-to-br from-purple-600 to-indigo-500">
  <h1>Supercharge Your Workflow ✨</h1>
  <div class="grid grid-cols-3 gap-8">
    <div class="p-8 rounded-3xl">⚡ <h3>Fast</h3><p>Blazing fast.</p></div>
    ...
  </div>
</section>

<!-- intentional -->
<section class="py-24">
  <p class="eyebrow">Sample lesson</p>
  <h1>Learn programming, CAD and electronics by building.</h1>
  <p class="max-w-[65ch]">Short written lessons, an editor you can run, and progress saved in this browser.</p>
  <pre class="mt-12">>>> print(f"Hello, Ada!")</pre>
</section>
```
