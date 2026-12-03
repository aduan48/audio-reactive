// Study widgets: a to-do list and a Pomodoro timer. Both are saved in localStorage,
// so they survive a reload (the timer keeps counting while the page is closed).

const $ = (id) => document.getElementById(id);
const load = (key, fallback) => {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
};
const save = (key, value) => localStorage.setItem(key, JSON.stringify(value));

// ---------- To-do list ----------
let todos = load('todos', []); // [{ text, done }]

function renderTodos() {
  const list = $('todo-list');
  list.replaceChildren(...todos.map((todo, i) => {
    const li = document.createElement('li');
    li.className = todo.done ? 'done' : '';

    const check = document.createElement('button');
    check.className = 'todo-check';
    check.setAttribute('aria-label', todo.done ? 'Mark not done' : 'Mark done');
    check.onclick = () => { todo.done = !todo.done; commit(); };

    // Click the text to edit it; Enter or clicking away saves, an empty task is removed.
    const text = document.createElement('span');
    text.className = 'todo-text';
    text.contentEditable = 'plaintext-only';
    text.textContent = todo.text;
    text.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); text.blur(); } };
    text.onblur = () => {
      const value = text.textContent.trim();
      if (value) todo.text = value; else todos.splice(i, 1);
      commit();
    };

    const del = document.createElement('button');
    del.className = 'todo-del';
    del.textContent = '×';
    del.setAttribute('aria-label', 'Delete task');
    del.onclick = () => { todos.splice(i, 1); commit(); };

    li.append(check, text, del);
    return li;
  }));
  const left = todos.filter((t) => !t.done).length;
  $('todo-count').textContent = todos.length ? `${left} left` : '';
  $('todo-clear').hidden = !todos.some((t) => t.done);
}

function commit() {
  save('todos', todos);
  renderTodos();
}

// ---------- Pomodoro ----------
const LENGTHS = { focus: 25 * 60, short: 5 * 60, long: 15 * 60 }; // seconds
const LABELS = { focus: 'Focus', short: 'Short break', long: 'Long break' };
const ROUNDS = 4; // a long break after every 4th focus

// endsAt is set while running; remaining is used while paused.
let pomo = load('pomodoro', { mode: 'focus', round: 1, running: false, remaining: LENGTHS.focus, endsAt: 0 });

const secondsLeft = () => (pomo.running ? Math.max(0, (pomo.endsAt - Date.now()) / 1000) : pomo.remaining);

function setMode(mode) {
  pomo.mode = mode;
  pomo.remaining = LENGTHS[mode];
  pomo.running = false;
  save('pomodoro', pomo);
}

function next() {
  if (pomo.mode === 'focus') setMode(pomo.round % ROUNDS === 0 ? 'long' : 'short');
  else { pomo.round = (pomo.round % ROUNDS) + 1; setMode('focus'); }
}

function toggle() {
  if (pomo.running) { pomo.remaining = secondsLeft(); pomo.running = false; }
  else { pomo.endsAt = Date.now() + pomo.remaining * 1000; pomo.running = true; }
  save('pomodoro', pomo);
  renderPomo();
}

// A soft two-note chime (no sound files needed).
function chime() {
  const ctx = new AudioContext();
  [660, 880].forEach((freq, i) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const at = ctx.currentTime + i * 0.35;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(0.15, at + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.001, at + 1.4);
    osc.connect(gain).connect(ctx.destination);
    osc.start(at);
    osc.stop(at + 1.5);
  });
  setTimeout(() => ctx.close(), 2500);
}

function renderPomo() {
  if (pomo.running && secondsLeft() <= 0) { // time's up: chime and move on (paused, so you choose when to start)
    chime();
    next();
  }
  const s = Math.ceil(secondsLeft());
  $('pomo-time').textContent = `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  $('pomo-mode').textContent = pomo.mode === 'focus' ? `${LABELS.focus} · ${pomo.round}/${ROUNDS}` : LABELS[pomo.mode];
  $('pomo-bar').style.width = `${(1 - secondsLeft() / LENGTHS[pomo.mode]) * 100}%`;
  $('pomo-toggle').textContent = pomo.running ? 'Pause' : 'Start';
  $('pomodoro').classList.toggle('on-break', pomo.mode !== 'focus');
}

export function initStudy() {
  $('todo-form').onsubmit = (e) => {
    e.preventDefault();
    const input = $('todo-input');
    const text = input.value.trim();
    if (text) { todos.push({ text, done: false }); commit(); }
    input.value = '';
  };
  $('todo-clear').onclick = () => { todos = todos.filter((t) => !t.done); commit(); };
  renderTodos();

  $('pomo-toggle').onclick = toggle;
  $('pomo-reset').onclick = () => { setMode(pomo.mode); renderPomo(); };
  $('pomo-skip').onclick = () => { next(); renderPomo(); };
  renderPomo();
  setInterval(renderPomo, 250);
}
