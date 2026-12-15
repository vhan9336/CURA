const VERTEX = `
attribute vec2 aPosition;
void main() {
  gl_Position = vec4(aPosition, 0.0, 1.0);
}
`;

const FRAGMENT = `
precision highp float;

uniform vec2 uResolution;
uniform float uTime;
uniform vec2 uPointer;
uniform vec3 uInk;
uniform vec3 uGreen;
uniform vec3 uAmber;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float fbm(vec2 p) {
  float value = 0.0;
  float amplitude = 0.5;
  for (int i = 0; i < 4; i++) {
    value += amplitude * noise(p);
    p = p * 2.02 + vec2(1.7, 9.2);
    amplitude *= 0.5;
  }
  return value;
}

void main() {
  vec2 uv = gl_FragCoord.xy / uResolution;
  vec2 p = uv;
  p.x *= uResolution.x / max(uResolution.y, 1.0);

  vec2 pointer = (uPointer - 0.5) * 0.6;
  float t = uTime * 0.075;
  float n = fbm(p * 2.35 + vec2(t, -t * 0.65) + pointer);

  float halo = smoothstep(0.95, 0.12, distance(uv, vec2(0.66, 0.26)));
  vec3 color = mix(uInk, uGreen, smoothstep(0.14, 0.8, n));
  color = mix(color, uAmber, smoothstep(0.56, 0.94, n + halo * 0.22) * 0.34);
  color *= 1.0 - 0.34 * smoothstep(0.42, 0.95, distance(uv, vec2(0.5)));

  gl_FragColor = vec4(color, 1.0);
}
`;

function parseColor(value, fallback) {
  const text = String(value || "").trim();
  const match = text.match(/^#([0-9a-f]{6})$/i);
  if (!match) {
    return fallback;
  }
  const number = Number.parseInt(match[1], 16);
  return [((number >> 16) & 255) / 255, ((number >> 8) & 255) / 255, (number & 255) / 255];
}

function tokenColor(name, fallback) {
  return parseColor(getComputedStyle(document.documentElement).getPropertyValue(name), fallback);
}

export function initShader(canvas) {
  const gl = canvas.getContext("webgl", {
    alpha: false,
    antialias: false,
    powerPreference: "low-power"
  });
  if (!gl) {
    return null;
  }

  const compile = (type, source) => {
    const shader = gl.createShader(type);
    if (!shader) {
      return null;
    }
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      gl.deleteShader(shader);
      return null;
    }
    return shader;
  };

  const vertex = compile(gl.VERTEX_SHADER, VERTEX);
  const fragment = compile(gl.FRAGMENT_SHADER, FRAGMENT);
  if (!vertex || !fragment) {
    if (vertex) gl.deleteShader(vertex);
    if (fragment) gl.deleteShader(fragment);
    return null;
  }

  const program = gl.createProgram();
  if (!program) {
    return null;
  }
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  gl.deleteShader(vertex);
  gl.deleteShader(fragment);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return null;
  }

  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 3, -1, -1, 3]),
    gl.STATIC_DRAW
  );
  const position = gl.getAttribLocation(program, "aPosition");
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);

  const uniforms = {
    resolution: gl.getUniformLocation(program, "uResolution"),
    time: gl.getUniformLocation(program, "uTime"),
    pointer: gl.getUniformLocation(program, "uPointer"),
    ink: gl.getUniformLocation(program, "uInk"),
    green: gl.getUniformLocation(program, "uGreen"),
    amber: gl.getUniformLocation(program, "uAmber")
  };

  let ink = tokenColor("--shader-a", [0.04, 0.25, 0.21]);
  let green = tokenColor("--shader-b", [0.08, 0.45, 0.39]);
  let amber = tokenColor("--shader-c", [0.77, 0.55, 0.31]);

  gl.useProgram(program);
  gl.uniform3fv(uniforms.ink, ink);
  gl.uniform3fv(uniforms.green, green);
  gl.uniform3fv(uniforms.amber, amber);

  let targetX = 0.5;
  let targetY = 0.42;
  let pointerX = targetX;
  let pointerY = targetY;
  let frame = 0;
  let last = 0;
  let start = performance.now();
  let inView = true;
  let disposed = false;
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const resize = () => {
    const rect = canvas.getBoundingClientRect();
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(1, Math.round(rect.width * ratio));
    const height = Math.max(1, Math.round(rect.height * ratio));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
      gl.viewport(0, 0, width, height);
      gl.uniform2f(uniforms.resolution, width, height);
    }
  };

  const draw = (now) => {
    gl.uniform1f(uniforms.time, (now - start) / 1000);
    gl.uniform2f(uniforms.pointer, pointerX, pointerY);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  const tick = (now) => {
    if (disposed || !inView || document.hidden) {
      frame = 0;
      return;
    }
    const delta = Math.min((now - (last || now)) / 1000, 0.05);
    last = now;
    pointerX += (targetX - pointerX) * Math.min(1, delta * 5);
    pointerY += (targetY - pointerY) * Math.min(1, delta * 5);
    resize();
    draw(now);
    if (!reduce) {
      frame = requestAnimationFrame(tick);
    } else {
      frame = 0;
    }
  };

  const startLoop = () => {
    if (disposed || reduce || frame) {
      return;
    }
    last = 0;
    frame = requestAnimationFrame(tick);
  };

  const stopLoop = () => {
    if (frame) {
      cancelAnimationFrame(frame);
      frame = 0;
    }
  };

  const onPointer = (event) => {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) {
      return;
    }
    targetX = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    targetY = 1 - Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height));
  };

  const onVisibility = () => {
    if (document.hidden) {
      stopLoop();
    } else {
      startLoop();
    }
  };

  const observer =
    "IntersectionObserver" in window
      ? new IntersectionObserver((entries) => {
          inView = entries.some((entry) => entry.isIntersecting);
          if (inView) {
            startLoop();
          } else {
            stopLoop();
          }
        })
      : null;

  const themeObserver = new MutationObserver(() => {
    ink = tokenColor("--shader-a", ink);
    green = tokenColor("--shader-b", green);
    amber = tokenColor("--shader-c", amber);
    gl.uniform3fv(uniforms.ink, ink);
    gl.uniform3fv(uniforms.green, green);
    gl.uniform3fv(uniforms.amber, amber);
    if (reduce) {
      resize();
      draw(performance.now());
    }
  });

  canvas.parentElement?.addEventListener("pointermove", onPointer, { passive: true });
  document.addEventListener("visibilitychange", onVisibility);
  observer?.observe(canvas);
  themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  window.addEventListener("resize", resize, { passive: true });

  const firstDraw = () => {
    resize();
    draw(performance.now());
    canvas.classList.add("is-live");
    start = performance.now();
    last = 0;
    startLoop();
  };

  if ("requestAnimationFrame" in window) {
    requestAnimationFrame(firstDraw);
  } else {
    firstDraw();
  }

  return () => {
    disposed = true;
    stopLoop();
    canvas.parentElement?.removeEventListener("pointermove", onPointer);
    document.removeEventListener("visibilitychange", onVisibility);
    window.removeEventListener("resize", resize);
    observer?.disconnect();
    themeObserver.disconnect();
    gl.deleteBuffer(buffer);
    gl.deleteProgram(program);
    gl.getExtension("WEBGL_lose_context")?.loseContext();
  };
}
