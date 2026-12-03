// Entry point: WebGL setup, the start buttons, keyboard controls and the per-frame loop.
import { startAudio } from './audio.js';
import { createVibe } from './vibe.js';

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
  const names = ['uRes', 'uTime', 'uBass', 'uMid', 'uTreble', 'uEnergy', 'uBeat', 'uColA', 'uColB', 'uColC'];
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
  if (e.key === 'f' || e.key === 'F') toggleFullscreen();
  if (e.key === 'h' || e.key === 'H') { // all widgets at once, for a clean screen
    hud.hidden = !hud.hidden;
    $('clock').hidden = hud.hidden;
    $('np').hidden = hud.hidden || !songKey;
  }
  if (e.key === 'ArrowUp') sensitivity = Math.min(4, sensitivity + 0.1);
  if (e.key === 'ArrowDown') sensitivity = Math.max(0.2, sensitivity - 0.1);
});
canvas.addEventListener('dblclick', toggleFullscreen);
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
    tick();
    setInterval(tick, 1000);
    pollNowPlaying();
    setInterval(pollNowPlaying, 3000);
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

async function pollNowPlaying() {
  try {
    const res = await fetch('/nowplaying');
    song = res.ok ? await res.json() : null; // 404 when served without server.py: just no song info
    songAt = performance.now();
  } catch { return; } // server stopped: keep what's shown

  $('np').hidden = !song || hud.hidden; // H hides it too
  const key = song ? `${song.title}|${song.artist}` : '';
  if (!song || key === songKey) { songKey = key; return; }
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
  let lastHud = 0;

  function frame(now) {
    const dt = Math.min(0.1, (now - last) / 1000); // clamp so a background tab doesn't jump
    last = now;
    const s = vibe.update(audio.read(), dt, sensitivity);

    gl.uniform2f(u.uRes, canvas.width, canvas.height);
    gl.uniform1f(u.uTime, s.phase);
    gl.uniform1f(u.uBass, s.bass);
    gl.uniform1f(u.uMid, s.mid);
    gl.uniform1f(u.uTreble, s.treble);
    gl.uniform1f(u.uEnergy, s.energy);
    gl.uniform1f(u.uBeat, s.beat);
    gl.uniform3fv(u.uColA, s.colors[0]);
    gl.uniform3fv(u.uColB, s.colors[1]);
    gl.uniform3fv(u.uColC, s.colors[2]);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    if (!hud.hidden && now - lastHud > 100) { lastHud = now; updateHud(s); } // 10x/s is plenty for text
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}
