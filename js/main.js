// Entry point: WebGL setup, the start buttons, keyboard controls and the per-frame loop.
import { startAudio } from './audio.js';
import { createVibe } from './vibe.js';
import { initStudy } from './study.js';

const canvas = document.getElementById('canvas');
const startScreen = document.getElementById('start');
const errorBox = document.getElementById('error');
const hud = document.getElementById('hud');

// ---------- WebGL setup ----------
const gl = canvas.getContext('webgl');
if (!gl) errorBox.textContent = 'WebGL is not available in this browser.';

// One big triangle that covers the screen. All the drawing happens in the fragment shader.
const VERTEX_SHADER = `
attribute vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
`;

function compile(type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
  return shader;
}

async function createProgram() {
  const fragSource = await (await fetch('shaders/visual.frag')).text();
  const program = gl.createProgram();
  gl.attachShader(program, compile(gl.VERTEX_SHADER, VERTEX_SHADER));
  gl.attachShader(program, compile(gl.FRAGMENT_SHADER, fragSource));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);

  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const aPos = gl.getAttribLocation(program, 'aPos');
  gl.enableVertexAttribArray(aPos);
  gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

  // Look up every uniform once: u.uBass, u.uColA, ...
  const names = ['uRes', 'uTime', 'uBass', 'uMid', 'uTreble', 'uEnergy', 'uBeat', 'uColA', 'uColB', 'uColC', 'uTrail', 'uCursor', 'uPush'];
  return Object.fromEntries(names.map((n) => [n, gl.getUniformLocation(program, n)]));
}

// Match the canvas pixels to the screen. Capped at 1.5x on Retina so the noise shader stays smooth.
function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  canvas.width = Math.floor(innerWidth * dpr);
  canvas.height = Math.floor(innerHeight * dpr);
  gl.viewport(0, 0, canvas.width, canvas.height);
}

// ---------- Controls ----------
let sensitivity = 1;

function toggleFullscreen() {
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen().catch(() => {});
}

addEventListener('keydown', (e) => {
  if (e.target.closest?.('input, [contenteditable]')) return; // typing a task, not a shortcut
  if (e.key === 'f' || e.key === 'F') toggleFullscreen();
  if (e.key === 'h' || e.key === 'H') document.body.classList.toggle('widgets-off'); // clean screen
  if (e.key === 'ArrowUp') sensitivity = Math.min(4, sensitivity + 0.1);
  if (e.key === 'ArrowDown') sensitivity = Math.max(0.2, sensitivity - 0.1);
});
canvas.addEventListener('dblclick', toggleFullscreen);

// ---------- Mouse orb ----------
// Mouse in the shader's coordinates: (0,0) at the center, y up, 1 unit = screen height.
const mouse = { x: 0, y: 0, seen: 0, dragging: false };
addEventListener('pointermove', (e) => {
  mouse.x = (e.clientX - innerWidth / 2) / innerHeight;
  mouse.y = (innerHeight / 2 - e.clientY) / innerHeight;
  mouse.seen = performance.now();
});
canvas.addEventListener('pointerdown', () => { mouse.dragging = true; });
addEventListener('pointerup', () => { mouse.dragging = false; });
document.addEventListener('pointerleave', () => { mouse.seen = 0; });
addEventListener('resize', resize);

// ---------- Start ----------
async function start(source) {
  errorBox.textContent = '';
  try {
    const uniforms = await createProgram();
    const audio = await startAudio(source);
    const vibe = createVibe(audio.sampleRate, audio.binCount);
    startScreen.hidden = true;
    startScreen.style.display = 'none';
    resize();
    hud.hidden = false;
    $('clock').hidden = false;
    $('todo').hidden = false;
    $('pomodoro').hidden = false;
    initStudy();
    tick();
    setInterval(tick, 1000);
    pollNowPlaying();
    toggleFullscreen(); // may be blocked if the picker took too long; press F then
    run(uniforms, audio, vibe);
  } catch (err) {
    errorBox.textContent = err.message || String(err);
  }
}

document.getElementById('btn-system').onclick = () => start('system');
document.getElementById('btn-input').onclick = () => start('input');

// ---------- Song analytics card ----------
const $ = (id) => document.getElementById(id);
const meters = ['energy', 'bass', 'mid', 'treble', 'brightness'].map((k) => [k, $('m-' + k)]);

function updateHud(s) {
  $('hud-mood').textContent = s.mood;
  $('hud-swatch').style.color = $('hud-swatch').style.background =
    `rgb(${s.colors[2].map((c) => Math.round(c * 255)).join(',')})`;
  for (const [k, el] of meters) el.style.width = `${Math.round(Math.min(1, s[k]) * 100)}%`;
  $('hud-bpm').textContent = s.beatRate > 0 ? `~${Math.round(s.beatRate * 60)} BPM` : '— BPM';
  $('hud-sens').textContent = `Sensitivity ${sensitivity.toFixed(1)}`;
}

// ---------- Now playing (Spotify / Apple Music, read by server.py) ----------
let songKey = '';
let song = null, songAt = 0; // last answer from the server, and when it came

const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

// Served by server.py: ask it directly. Anywhere else (GitHub Pages): ask server.py on this Mac,
// if it's running. 127.0.0.1 rather than "localhost" because server.py only listens on IPv4.
const LOCAL = ['localhost', '127.0.0.1'].includes(location.hostname);
const NOW_PLAYING_URL = LOCAL ? '/nowplaying' : 'http://127.0.0.1:8000/nowplaying';

async function pollNowPlaying() {
  const ok = await checkNowPlaying();
  setTimeout(pollNowPlaying, ok ? 3000 : 15000); // server not running: check back less often
}

async function checkNowPlaying() {
  let ok = true;
  try {
    const res = await fetch(NOW_PLAYING_URL);
    ok = res.ok;
    song = ok ? await res.json() : null; // 404 from a plain static server: just no song info
  } catch {
    ok = false; // server.py isn't running (or the browser blocked asking it)
    song = null;
  }
  songAt = performance.now();

  $('np').hidden = !song;
  const key = song ? `${song.title}|${song.artist}` : '';
  if (!song || key === songKey) { songKey = key; return ok; }
  songKey = key;
  $('np-title').textContent = song.title;
  $('np-artist').textContent = song.artist;
  $('np-album').textContent = song.album;
  $('np-art').src = song.artwork || '';

  // New song: fade its title in at the center. Re-adding the class restarts the animation.
  const intro = $('np-intro');
  $('np-intro-title').textContent = song.title;
  $('np-intro-artist').textContent = song.artist;
  intro.classList.remove('show');
  void intro.offsetWidth;
  intro.classList.add('show');
  return ok;
}

// ---------- Clock + song progress, once a second ----------
function tick() {
  const now = new Date();
  $('clock-time').textContent = now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  $('clock-date').textContent = now.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' });

  if (song && song.duration) {
    // Between polls, count forward from the last known position.
    const pos = Math.min(song.duration, (song.position || 0) + (performance.now() - songAt) / 1000);
    $('np-bar').style.width = `${(pos / song.duration) * 100}%`;
    $('np-pos').textContent = clock(pos);
    $('np-dur').textContent = clock(song.duration);
  }
}

// ---------- Frame loop ----------
function run(u, audio, vibe) {
  let last = performance.now();
  const trail = new Float32Array(16); // 8 points: the orb, then each point chasing the one before it
  let cursor = 0, push = 0;
  let lastHud = 0;

  function frame(now) {
    const dt = Math.min(0.1, (now - last) / 1000); // clamp so a background tab doesn't jump
    last = now;
    const s = vibe.update(audio.read(), dt, sensitivity);

    gl.uniform2f(u.uRes, canvas.width, canvas.height);
    gl.uniform1f(u.uTime, s.phase);
    gl.uniform1f(u.uBass, s.swell);   // the visuals get the slow, breathing versions
    gl.uniform1f(u.uMid, s.mid);
    gl.uniform1f(u.uTreble, s.treble);
    gl.uniform1f(u.uEnergy, s.energy);
    gl.uniform1f(u.uBeat, s.breath);
    gl.uniform3fv(u.uColA, s.colors[0]);
    gl.uniform3fv(u.uColB, s.colors[1]);
    gl.uniform3fv(u.uColC, s.colors[2]);

    // The orb floats after the mouse; each trail point lags behind the one before, so the trail flows.
    for (let i = 0; i < 8; i++) {
      const [tx, ty] = i === 0 ? [mouse.x, mouse.y] : [trail[i * 2 - 2], trail[i * 2 - 1]];
      const k = 1 - Math.exp(-dt / (i === 0 ? 0.06 : 0.11));
      trail[i * 2] += (tx - trail[i * 2]) * k;
      trail[i * 2 + 1] += (ty - trail[i * 2 + 1]) * k;
    }
    const active = now - mouse.seen < 4000; // fades away after 4 s without moving
    cursor += ((active ? 1 : 0) - cursor) * (1 - Math.exp(-dt / 0.4));
    push += ((mouse.dragging ? 1 : 0) - push) * (1 - Math.exp(-dt / (mouse.dragging ? 0.25 : 1.5))); // stars drift back slowly
    gl.uniform2fv(u.uTrail, trail);
    gl.uniform1f(u.uCursor, cursor);
    gl.uniform1f(u.uPush, push);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    if (!hud.hidden && now - lastHud > 100) { lastHud = now; updateHud(s); } // 10x/s is plenty for text
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}
