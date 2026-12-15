---
name: glsl-shaders
description: Fluid iridescent mesh gradients, noise distortion waves and reactive shader backgrounds on Canvas or WebGL. Use when a hero needs a living surface rather than a static image.
---

# GLSL shaders

A shader earns its place by responding to something: time (very slowly), the pointer, or scroll. Otherwise use a still image.

## Rules

1. **One fullscreen quad.** Render a single triangle from a vertex shader and do the work in the fragment shader.
2. **Keep the palette in uniforms**, sampled from CSS tokens. A shader with hardcoded colours breaks on theme change.
3. **Time drives at 0.1–0.3 units per second.** Fast noise reads as a screensaver.
4. **Pointer input is a smoothed uniform** (`lerp` toward the target), never the raw pixel position.
5. **Precision:** `precision highp float;` and `mediump` only where it does not band.
6. **Resolution uniform:** scale UVs by `uResolution` so the pattern does not stretch on resize, and cap DPR at 2.
7. **Stop when hidden.** Use `IntersectionObserver` and `visibilitychange`. A shader background behind three screens costs real battery.
8. **Reduced motion:** freeze time at a still frame, keep the pointer response off.
9. **Fallback:** a CSS gradient with the same colours in a `background-image` underneath. If the context fails, the page still looks right.
10. **No shader on a scroll list.** Effects belong to a bounded surface, never to text.

## Pattern

```glsl
precision highp float;
uniform vec2 uResolution;
uniform float uTime;
uniform vec2 uPointer;
uniform vec3 uInk;
uniform vec3 uAccent;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x),
             mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}

void main() {
  vec2 uv = gl_FragCoord.xy / uResolution;
  float n = noise(uv * 3.0 + uTime * 0.15 + uPointer * 0.4);
  vec3 col = mix(uInk, uAccent, smoothstep(0.35, 0.75, n));
  gl_FragColor = vec4(col, 1.0);
}
```

## Guardrails

- Fragment cost under ~40 texture-free noise octaves; above that, drop to 30fps or reduce octaves on mobile.
- Never `requestAnimationFrame` a shader that is not on screen.
- Test on a low-end phone: if the page scrolls at 40fps, cut octaves or the surface.
