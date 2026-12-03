// Fragment shader: runs once per pixel, every frame.
// Look: a calm mesh gradient. Large soft fields of color drift on slow orbits and melt into
// each other, like light seen through frosted glass. The music only makes it breathe:
// bass swells the fields, beats bloom soft light, treble lifts the highlights.
precision highp float;

uniform vec2  uRes;      // canvas size in pixels
uniform float uTime;     // animation clock (a little faster when the music is louder)
uniform float uBass;     // 0..1, eased
uniform float uMid;      // 0..1, eased
uniform float uTreble;   // 0..1, eased
uniform float uEnergy;   // 0..1, slow
uniform float uBeat;     // jumps on a beat, then fades over ~0.5 s
uniform vec3  uColA;     // mood palette: deep base
uniform vec3  uColB;     //               main
uniform vec3  uColC;     //               accent

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

// Gaussian falloff: what a heavy blur of a solid shape looks like.
float blob(vec2 p, vec2 c, float size) {
  vec2 d = p - c;
  return exp(-dot(d, d) / (size * size));
}

void main() {
  vec2 uv = (gl_FragCoord.xy - 0.5 * uRes) / uRes.y; // y spans -0.5..0.5
  float t = uTime;

  // Slow, smooth warp so the fields flow like liquid instead of sliding as circles. Mids stir it.
  vec2 p = uv;
  float stir = 0.12 + uMid * 0.06;
  p += stir * vec2(sin(p.y * 2.3 + t * 0.31), cos(p.x * 1.9 - t * 0.27));
  p += stir * 0.6 * vec2(sin(p.y * 3.7 - t * 0.23 + 1.3), cos(p.x * 3.1 + t * 0.19 + 0.7));

  float breathe = 1.0 + uBass * 0.25; // bass swells every field a little
  vec3 light = mix(uColC, vec3(1.0), 0.35);
  vec3 col = uColA;
  col = mix(col, uColB,                 0.95 * blob(p, vec2(sin(t * 0.21) * 0.55, cos(t * 0.17) * 0.25), 0.4 * breathe));
  col = mix(col, uColC,                 0.9 * blob(p, vec2(cos(t * 0.15 + 2.0) * 0.6, sin(t * 0.19 + 1.0) * 0.3), 0.3 * breathe));
  col = mix(col, mix(uColB, uColA, 0.5), 0.8 * blob(p, vec2(sin(t * 0.12 + 4.0) * 0.7, cos(t * 0.23 + 3.0) * 0.32), 0.35 * breathe));
  col = mix(col, light,                 0.35 * blob(p, vec2(cos(t * 0.18 + 5.0) * 0.45, sin(t * 0.14 + 2.5) * 0.2), 0.18 * breathe));
  col = mix(col, uColB,                 0.85 * blob(p, vec2(sin(t * 0.09 + 1.5) * 0.8, cos(t * 0.11 + 4.5) * 0.35), 0.28 * breathe));

  // Beats bloom soft light from a few slowly wandering points, like drops of light in water.
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    vec2 c = vec2(sin(t * 0.13 + fi * 2.1) * 0.5, cos(t * 0.11 + fi * 1.7) * 0.25);
    float size = 0.12 + uBeat * 0.18 + uBass * 0.08;
    col += light * blob(uv, c, size) * (0.02 + uBeat * 0.14 + uBass * 0.05);
  }

  // Treble lifts a gentle sheen across the top.
  col += light * (0.04 + uTreble * 0.1) * smoothstep(0.6, -0.1, length(uv - vec2(-0.3, 0.45)));

  // Gentle tone curve: keeps highlights creamy instead of clipping, and keeps colors saturated.
  col = col / (1.0 + col * 0.25) * 1.15;

  // Gentle vignette, then fine grain (dither) so the gradients never band.
  col *= 1.0 - 0.6 * dot(uv, uv);
  col += (hash(gl_FragCoord.xy + fract(t) * 61.0) - 0.5) * (1.5 / 255.0);

  gl_FragColor = vec4(col, 1.0);
}
