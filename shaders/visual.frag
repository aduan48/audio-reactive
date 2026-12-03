// Fragment shader: runs once per pixel, every frame.
// Look: gazing into a dark ocean at night. Far below, a slow galaxy turns (nebula + stars);
// above it soft mood gradients drift, and glowing orbs of colored energy wander about.
// Everything is seen through a moving water surface, which bends it and scatters faint caustic light.
// Music makes it breathe: bass swells the orbs, beats flare them, mids stir the water, treble makes stars twinkle.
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

float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x),
             mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}

float fbm(vec2 p) {
  float v = 0.0, amp = 0.5;
  for (int i = 0; i < 5; i++) {
    v += amp * noise(p);
    p = mat2(0.8, 0.6, -0.6, 0.8) * p * 2.03;
    amp *= 0.5;
  }
  return v;
}

// Water caustics: the wobbling web of light on the floor of a pool.
float caustic(vec2 p, float t) {
  p -= 250.0; // the formula is tuned for coordinates far from 0; near 0 it goes blank
  vec2 i = p;
  float c = 1.0;
  for (int n = 0; n < 4; n++) {
    float tt = t * (1.0 - 3.5 / float(n + 1));
    i = p + vec2(cos(tt - i.x) + sin(tt + i.y), sin(tt - i.y) + cos(tt + i.x));
    c += 1.0 / length(vec2(p.x / (sin(i.x + tt) / 0.005), p.y / (cos(i.y + tt) / 0.005)));
  }
  c = 1.17 - pow(c / 4.0, 1.4);
  return min(pow(abs(c), 6.0), 1.0); // the light lines blow up toward infinity, so cap them
}

// Stars: at most one per grid cell, each twinkling on its own rhythm.
float stars(vec2 p, float scale, float t) {
  vec2 g = p * scale;
  vec2 id = floor(g), f = fract(g) - 0.5;
  float h = hash(id);
  if (h > 0.07) return 0.0;                       // most cells are empty
  vec2 pos = (vec2(hash(id + 3.1), hash(id + 7.7)) - 0.5) * 0.7;
  float d = length(f - pos) / scale;              // distance in screen units
  float twinkle = 0.6 + 0.4 * sin(t * (2.0 + h * 12.0) + h * 40.0) * (0.5 + uTreble);
  return exp(-d * d * 500000.0) * twinkle * (0.5 + h * 10.0); // ~1-2 px points
}

// A soft round glow: bright Gaussian heart plus a wide halo that spills around it.
vec3 glow(vec2 d, float size, vec3 color, float halo) {
  float dd = dot(d, d), s2 = size * size;
  return color * (exp(-dd / s2) * 0.9 + s2 * 2.5 / (dd + s2 * 2.5) * halo);
}

void main() {
  vec2 uv = (gl_FragCoord.xy - 0.5 * uRes) / uRes.y; // y spans -0.5..0.5
  float t = uTime;

  // ---- The water surface: gentle swells that bend everything below. Mids stir it. ----
  float stir = 0.010 + uMid * 0.012;
  vec2 wave = vec2(sin(uv.y * 7.0 + t * 0.9) + sin(uv.x * 4.3 - uv.y * 3.1 + t * 0.7),
                   cos(uv.x * 6.0 - t * 0.8) + sin(uv.x * 3.7 + uv.y * 5.2 + t * 0.6));
  vec2 p = uv + wave * stir;

  // ---- Deep below: a slow galaxy ----
  float r = length(p);
  float swirl = atan(p.y, p.x) + log(r + 0.05) * 2.2 - t * 0.04; // logarithmic spiral arms
  vec2 sp = vec2(cos(swirl), sin(swirl)) * (r * 2.5 + 0.3);
  float arms = 0.5 + 0.5 * sin(swirl * 2.0 + fbm(sp * 1.5) * 2.5);
  float neb = fbm(sp * 2.0 + vec2(t * 0.02, 0.0)) * arms;
  neb *= smoothstep(1.2, 0.0, r);                                // fades out toward the edges

  vec3 col = uColA * 0.25;                                        // the dark ocean
  col += mix(uColA, uColB, neb) * neb * 0.8;                    // nebula dust
  col += mix(uColB, uColC, 0.5) * exp(-r * r * 18.0) * 0.25;     // galaxy core glow

  // Stars at two depths, drifting at different speeds (parallax).
  vec2 drift = vec2(t * 0.006, t * 0.003);
  float st = stars(p + drift, 60.0, t) + stars(p * 1.3 - drift * 1.8 + 4.0, 95.0, t * 1.3) * 0.7;
  col += mix(vec3(1.0), uColC, 0.25) * st;

  // ---- Mood gradients: big, dim, slowly drifting veils of color ----
  vec2 q = p + 0.12 * vec2(sin(p.y * 2.3 + t * 0.21), cos(p.x * 1.9 - t * 0.18));
  vec2 v1 = q - vec2(sin(t * 0.07) * 0.6, cos(t * 0.05) * 0.3);
  vec2 v2 = q - vec2(cos(t * 0.06 + 2.0) * 0.7, sin(t * 0.08 + 1.0) * 0.3);
  col += uColB * 0.3 * exp(-dot(v1, v1) * 3.0);
  col += uColC * 0.18 * exp(-dot(v2, v2) * 4.0);

  // ---- Orbs of energy in the mood colors, wandering at different depths ----
  vec3 light = mix(uColC, vec3(1.0), 0.4);
  for (int i = 0; i < 7; i++) {
    float fi = float(i);
    float depth = 0.55 + 0.45 * hash(vec2(fi, 9.1));             // nearer orbs are bigger and brighter
    vec2 c = vec2(sin(t * (0.11 + 0.03 * fi) + fi * 2.4) * 0.75,
                  cos(t * (0.09 + 0.025 * fi) + fi * 1.3) * 0.38);
    float pulse = 0.5 + 0.5 * sin(t * 2.0 + fi * 1.7);           // each orb breathes on its own phase
    float size = depth * (0.03 + uBass * 0.025 * (0.5 + pulse) + uBeat * 0.02);
    float k = mod(fi, 3.0);
    vec3 orb = k < 1.0 ? uColB : (k < 2.0 ? uColC : light);
    col += glow(p - c, size, orb, 0.5 + uBeat * 0.3) * depth;
  }

  // ---- Light from the surface: faint caustics rippling over everything ----
  float cl = caustic(uv * 2.6 + vec2(t * 0.06, -t * 0.03), t * 0.3);
  col += light * cl * (0.05 + uBass * 0.05) * (0.3 + length(col));

  // Soft tone curve (bright orbs stay creamy), deep vignette, and dither against banding.
  col = col / (1.0 + col * 0.35) * 1.2;
  col *= 1.0 - 0.9 * dot(uv, uv);
  col += (hash(gl_FragCoord.xy + fract(t) * 61.0) - 0.5) * (1.5 / 255.0);

  gl_FragColor = vec4(col, 1.0);
}
