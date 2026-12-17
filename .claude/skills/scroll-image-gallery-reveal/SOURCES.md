# Sources: scroll-image-gallery-reveal

## Corpus files consulted

| File | Lines | What it contributed |
|---|---|---|
| `_raw/s1gmamale1_apple-design-skills/skills/apple-design-web/references/scrollytelling-techniques.md` | 976 | Clip-path text wipe recipe (adapted for images), IntersectionObserver reveal, CSS scroll-driven view() animation, sticky-pinned scene with sub-threshold callouts. Directly informed the clip-path wipe reveal system. |
| `_raw/MustBeSimo_cinematic-scroll-skill/SKILL.md` | 1117 | Chapter structure (5-8 chapters mapped to gallery acts), scroll budget per chapter (150-400vh mapped to crossfade section), mobile degradation tiers, transition type alternation rule. Informed act structure and the "no adjacent repeats" rule. |
| `_raw/freshtechbro_claudedesignskills/.factory/droids/scroll-reveal-libraries.md` | 362 | IntersectionObserver reveal patterns (vanilla, React, Vue), stagger reveals with delayed class toggles. Informed the stagger group implementation. |
| `_raw/zarazhangrui_frontend-slides/bold-template-pack/templates/soft-editorial/design.md` | 626 | Editorial design language: cream/off-white palette, serif typography, card layouts, generous whitespace. Informed the light-theme variant and editorial grid spacing. |
| `_raw/MariusYvard_NullToHero/null-to-hero/skills/siteasy/references/parallax.md` | 443 | Parallax engineering: scale compensation, overflow hidden for bleed room, vestibular accessibility, Core Web Vitals discipline. Directly informed the parallax image treatment and performance budget. |
| `_raw/greensock_gsap-skills/skills/gsap-scrolltrigger/SKILL.md` | 296 | ScrollTrigger toggleActions, scrub, pin, batch. Used for per-image trigger configuration. |

## Primitive skills cross-referenced

| Slug | What it contributes |
|---|---|
| `scroll-reveal-choreography` | Entrance animation patterns (fade, scale, slide). This toolkit extends those patterns with clip-path reveals. |
| `parallax-depth-systems` | Depth-ratio calculator, scale compensation for parallax, overflow:hidden technique. |
| `sticky-pinning-sequences` | CSS sticky vs GSAP pin for the crossfade section. This toolkit uses CSS sticky. |
| `scroll-progress-storytelling` | Act/beat pacing model adapted for visual gallery (hero, editorial grid, feature, closing). |
| `gsap-scrolltrigger` | ScrollTrigger API for per-image triggers. |
| `horizontal-scroll-gallery` | Alternative horizontal layout for galleries. Cross-referenced as a sibling, not a dependency. |
| `image-sequence-scrubbing` | Alternative scrubbed product-reveal technique. Different from crossfade. |

## Hero skills cross-referenced

| Slug | Connection |
|---|---|
| `hero-liquid-distortion-image` | Image-forward hero with WebGL distortion. Potential Act 1 replacement for galleries with a single dominant hero image. |
| `hero-split-editorial` | Split-screen editorial layout. Can serve as the gallery's opening hero act. |
