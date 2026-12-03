// Fragment shader: runs once per pixel, every frame.
// Look: gazing into a dark ocean at night under the stars, with a slit-scan light corridor
// (after the Stargate sequence in 2001) rushing toward the horizon; soft mood gradients drift,
// a few giant glows of colored light move slowly beneath the surface, and motes of light drift up.
// Everything is seen through a moving water surface, which bends it and scatters faint caustic light.
// Music makes it breathe: bass swells the giants, beats flare them, mids stir the water, treble makes stars twinkle.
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
uniform vec2  uTrail[8]; // mouse orb: [0] is the orb, the rest its trail (screen coords like uv below)
uniform float uCursor;   // 0..1, mouse orb visibility
uniform float uPush;     // 0..1, how hard dragging pushes the stars aside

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

// A soft round glow: bright Gaussian heart (whiter at the center, like light from within)
// plus a wide halo that spills around it.
vec3 glow(vec2 d, float size, vec3 color, float halo) {
  float dd = dot(d, d), s2 = size * size;
  float core = exp(-dd / s2);
  return mix(color, vec3(1.0), core * core * 0.35) * core * 0.7 + color * (s2 * 2.0 / (dd + s2 * 2.0) * halo);
}

// Light motes: soft specks drifting up through the water, swaying as they go.
// blur widens the edge, so near (big, blurry) and far (small, sharp) layers fake depth of field.
float motes(vec2 p, float scale, float t, float size, float blur) {
  vec2 g = p * scale - vec2(0.0, t * 0.25);           // drifting upward
  vec2 id = floor(g);
  float h = hash(id + 17.0);
  if (h > 0.12) return 0.0;                           // sparse
  vec2 f = fract(g) - 0.5;
  vec2 pos = (vec2(hash(id + 1.3), hash(id + 5.9)) - 0.5) * 0.6;
  pos.x += 0.15 * sin(t * 0.7 + h * 60.0);            // sway
  float d = length(f - pos);
  float twinkle = 0.55 + 0.45 * sin(t * (1.0 + h * 5.0) + h * 80.0);
  return smoothstep(size + blur, size - blur * 0.5, d) * twinkle;
}

void main() {
  vec2 uv = (gl_FragCoord.xy - 0.5 * uRes) / uRes.y; // y spans -0.5..0.5
  float t = uTime;

  // A slow, breathing camera: barely-there roll and a gentle push-in on the bass.
  vec2 screen = uv;                                // unrotated, for the mouse orb
  float roll = sin(t * 0.031) * 0.06;
  mat2 cam = mat2(cos(roll), -sin(roll), sin(roll), cos(roll)) * (1.0 - uBass * 0.015);
  uv = cam * uv;
  vec2 mouse = cam * uTrail[0];                    // the mouse in the same rotated space as the stars

  // Dragging the orb parts the stars: look things up closer to the mouse, so they appear pushed outward.
  vec2 fromMouse = uv - mouse;
  vec2 part = fromMouse * uPush * 0.7 * exp(-dot(fromMouse, fromMouse) / 0.035);

  // ---- The water surface: gentle swells that bend everything below. Mids stir it. ----
  float stir = 0.010 + uMid * 0.012;
  vec2 wave = vec2(sin(uv.y * 7.0 + t * 0.9) + sin(uv.x * 4.3 - uv.y * 3.1 + t * 0.7),
                   cos(uv.x * 6.0 - t * 0.8) + sin(uv.x * 3.7 + uv.y * 5.2 + t * 0.6));
  vec2 p = uv + wave * stir;

  // The dark ocean: a deep gradient whose direction and tint slowly shift.
  float ga = t * 0.03;
  float g = dot(uv, vec2(cos(ga), sin(ga))) + 0.5;               // 0..1 across the screen, rotating
  vec3 deep = uColA * 0.35;
  vec3 tint = mix(uColB, uColC, 0.5 + 0.5 * sin(t * 0.05)) * 0.13;
  vec3 col = mix(deep, tint, smoothstep(-0.2, 1.1, g));
  col += uColB * 0.05 * (0.5 + 0.5 * sin(uv.x * 1.7 - uv.y * 1.3 + t * 0.09)); // a second slow wave of color

  // ---- Stargate corridor: slit-scan light streaking toward you on planes above and below ----
  float ay = abs(p.y);
  float z = 0.1 / max(ay, 0.015);                                 // depth along the plane
  float x = p.x * z + sign(p.y) * 5.0;                            // the two planes get different patterns
  float flow = z * 0.35 - t * 1.4;                                // patterns rush toward the viewer
  float streak = smoothstep(0.5, 0.8, fbm(vec2(x * 6.0, flow * 0.2)));  // crisp lines along the motion
  streak += 0.35 * smoothstep(0.45, 0.9, noise(vec2(x * 25.0, flow * 0.5))); // fine bright threads
  vec3 lightC = mix(uColC, vec3(1.0), 0.4);
  vec3 gateCol = mix(uColB, uColC, fbm(vec2(x * 0.8 + 11.0, flow * 0.05)));
  gateCol = mix(gateCol, lightC, 0.35 * (0.5 + 0.5 * sin(x * 0.35 + t * 0.12))); // colors slide across the lanes
  gateCol = mix(gateCol, vec3(1.0), 0.4 * smoothstep(0.55, 0.9, fbm(vec2(x * 9.0, flow * 0.6)) * streak * 0.5));
  float gateFade = exp(-z * 0.35) * smoothstep(0.02, 0.12, ay);  // dissolves into the distance
  col += gateCol * streak * gateFade * (0.6 + uEnergy * 0.5 + uBeat * 0.15);

  // The horizon where both planes meet: a thin luminous line, brightest in the middle.
  col += lightC * exp(-ay * ay * 1200.0) * exp(-p.x * p.x * 2.0) * (0.25 + uEnergy * 0.25 + uBeat * 0.1);
  col += uColB * exp(-ay * ay * 60.0) * exp(-p.x * p.x * 1.2) * 0.12; // and its soft haze

  // Stars at two depths, drifting at different speeds (parallax).
  vec2 drift = vec2(t * 0.006, t * 0.003);
  float st = stars(p - part + drift, 60.0, t) + stars((p - part) * 1.3 - drift * 1.8 + 4.0, 95.0, t * 1.3) * 0.7;
  col += mix(vec3(1.0), uColC, 0.25) * st;

  // ---- Mood gradients: big, dim, slowly drifting veils of color ----
  vec2 q = p + 0.12 * vec2(sin(p.y * 2.3 + t * 0.21), cos(p.x * 1.9 - t * 0.18));
  vec2 v1 = q - vec2(sin(t * 0.07) * 0.6, cos(t * 0.05) * 0.3);
  vec2 v2 = q - vec2(cos(t * 0.06 + 2.0) * 0.7, sin(t * 0.08 + 1.0) * 0.3);
  col += uColB * 0.2 * exp(-dot(v1, v1) * 3.0);
  col += uColC * 0.12 * exp(-dot(v2, v2) * 4.0);

  // ---- Giants: a few huge glows of mood-colored light, drifting slowly beneath the surface ----
  vec3 light = mix(uColC, vec3(1.0), 0.4);
  vec2 deepP = uv + wave * stir * 2.5;                           // deeper down, the water bends them more
  for (int i = 0; i < 5; i++) {
    float fi = float(i);
    float depth = 0.6 + 0.4 * hash(vec2(fi, 9.1));               // nearer giants are bigger and brighter
    vec2 c = vec2(sin(t * (0.04 + 0.012 * fi) + fi * 2.4) * 0.8,
                  cos(t * (0.035 + 0.01 * fi) + fi * 1.3) * 0.4);
    float breathe = 0.5 + 0.5 * sin(t * 0.35 + fi * 1.7);         // each one breathes on its own slow phase
    float size = depth * 0.26 * (1.0 + 0.08 * breathe + uBass * 0.15 + uBeat * 0.05);
    float k = mod(fi, 3.0);
    vec3 orb = k < 1.0 ? uColB : (k < 2.0 ? uColC : light);
    float shimmer = 0.75 + 0.5 * noise((deepP - c) * 5.0 + t * 0.3 + fi * 7.0); // light that seems alive
    col += glow(deepP - c, size, orb, 0.12 + uBeat * 0.05) * depth * 0.75 * shimmer;
  }

  // Light motes at two depths: far ones small and sharp, near ones big, soft and slow.
  float far = motes(p - part + 3.0, 14.0, t * 0.8, 0.04, 0.02);
  float near = motes((deepP - part) * 0.9 - 5.0, 5.0, t * 0.5, 0.06, 0.08);
  col += light * (far * 0.35 + near * 0.18) * (0.7 + uTreble * 0.6);

  // ---- Visitors: colorful orbs gliding across beneath the surface, at random times ----
  // Five independent streams with different timings; each crossing gets its own color, size and path.
  for (int lane = 0; lane < 5; lane++) {
    float fl = float(lane);
    float period = 9.0 + fl * 3.7;                                 // time units per possible crossing
    float trip = (t + fl * 5.3) / period;
    float id = floor(trip) + fl * 101.0;
    float along = fract(trip);
    if (hash(vec2(id, 3.7)) > 0.7) continue;                       // some windows stay empty: sporadic
    float dir = hash(vec2(id, 8.1)) < 0.5 ? 1.0 : -1.0;            // left-to-right or right-to-left
    float y0 = (hash(vec2(id, 1.9)) - 0.5) * 0.8;                  // enter here...
    float y1 = (hash(vec2(id, 4.4)) - 0.5) * 0.8;                  // ...leave there: diagonal paths
    float size = 0.05 + 0.05 * hash(vec2(id, 6.6));
    float fade = smoothstep(0.0, 0.15, along) * smoothstep(1.0, 0.85, along);
    float hue = hash(vec2(id, 2.2));                               // a random color per orb...
    vec3 iri = 0.5 + 0.5 * cos(6.2832 * (hue + along * 0.5 + vec3(0.0, 0.33, 0.67))); // ...that shimmers as it goes
    vec3 vcol = mix(uColC, iri, 0.9) * 1.7;
    for (int j = 0; j < 6; j++) {                                  // the orb plus a fading trail of light
      float back = float(j) * 0.025;
      float a = along - back;
      vec2 vp = vec2(dir * (a * 2.6 - 1.3), mix(y0, y1, a) + sin(a * 4.0 + id) * 0.06);
      float trail = 1.0 - float(j) / 6.0;
      col += glow(deepP - vp, size * (1.0 - back * 4.0), vcol, 0.3) * fade * trail * trail * (j == 0 ? 1.0 : 0.45);
    }
  }

  // ---- Your mouse: a glowing orb of light with a flowing comet trail ----
  if (uCursor > 0.0) {
    vec3 mcol = mix(light, vec3(1.0), 0.3);
    for (int j = 0; j < 8; j++) {
      float k = 1.0 - float(j) / 8.0;                              // 1 at the orb, fading down the trail
      col += glow(screen - uTrail[j], 0.022 * (0.4 + 0.6 * k), mix(uColB, mcol, k), 0.35) * k * uCursor * (j == 0 ? 1.4 : 0.6);
    }
  }

  // ---- Light from the surface: faint caustics rippling over everything ----
  float cl = caustic(uv * 2.6 + vec2(t * 0.06, -t * 0.03), t * 0.3);
  col += light * cl * (0.05 + uBass * 0.05) * (0.3 + length(col));

  // Exposure, then a soft tone curve so bright spots roll off gently instead of blowing out.
  const float EXPOSURE = 0.6; // overall brightness: raise or lower to taste
  col *= EXPOSURE;
  col = col / (1.0 + col * 0.6) * 1.1;
  col = max(mix(vec3(dot(col, vec3(0.299, 0.587, 0.114))), col, 1.35), 0.0); // richer color, less grey
  col *= 1.0 - 0.9 * dot(uv, uv);
  col += (hash(gl_FragCoord.xy + fract(t) * 61.0) - 0.5) * (1.5 / 255.0);

  gl_FragColor = vec4(col, 1.0);
}
