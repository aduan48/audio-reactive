// "Vibe" analysis: turns raw frequency data into
//   - fast values (bass / mid / treble / beat) that make the visuals pulse
//   - slow values (energy, brightness, beats per second) that pick a mood
//   - a color palette that drifts toward the current mood's colors
// No browser APIs here, so it runs in Node for the tests too.

// Frequency ranges in Hz.
const BANDS = {
  bass: [20, 150],
  mid: [150, 2000],
  treble: [2000, 12000],
};

// Each mood is three colors (RGB 0..1): background, main, accent.
export const MOODS = {
  chill:  [[0.03, 0.06, 0.18], [0.12, 0.36, 0.86], [0.56, 0.86, 1.00]], // deep blues
  dreamy: [[0.10, 0.06, 0.24], [0.58, 0.44, 0.96], [1.00, 0.74, 0.88]], // lavender / pink
  groovy: [[0.16, 0.04, 0.22], [0.84, 0.26, 0.62], [1.00, 0.64, 0.42]], // magenta / peach
  hype:   [[0.20, 0.03, 0.10], [0.98, 0.30, 0.34], [1.00, 0.80, 0.40]], // coral / gold
  bright: [[0.02, 0.14, 0.18], [0.10, 0.72, 0.74], [0.76, 1.00, 0.60]], // teal / mint
};

// Mood thresholds. Tune these if your music lands in the wrong mood (the HUD shows the live numbers).
const QUIET_ENERGY = 0.30;    // below this the mood is chill or dreamy
const HYPE_ENERGY = 0.50;     // above this, with lots of beats, the mood is hype
const HYPE_BEATS = 1.3;       // beats per second needed for hype
const BRIGHT = 0.42;          // treble share above this counts as "bright"

/** Pick a mood name from the slow-moving stats. */
export function classifyMood({ energy, brightness, beatRate }) {
  if (energy < QUIET_ENERGY) return brightness > BRIGHT ? 'dreamy' : 'chill';
  if (energy > HYPE_ENERGY && beatRate > HYPE_BEATS) return 'hype';
  if (brightness > BRIGHT) return 'bright';
  return 'groovy';
}

// Move `current` toward `target` smoothly. tau = seconds to get about 63% of the way.
const approach = (current, target, dt, tau) => current + (target - current) * (1 - Math.exp(-dt / tau));

export function createVibe(sampleRate, binCount) {
  const hzPerBin = sampleRate / 2 / binCount;
  const toBins = ([lo, hi]) => [Math.max(1, Math.round(lo / hzPerBin)), Math.min(binCount, Math.round(hi / hzPerBin))];
  const ranges = Object.fromEntries(Object.entries(BANDS).map(([k, r]) => [k, toBins(r)]));

  const average = (freq, [from, to]) => {
    let sum = 0;
    for (let i = from; i < to; i++) sum += freq[i];
    return sum / Math.max(1, to - from) / 255;
  };

  let time = 0;
  let bassAvg = 0;         // recent bass level, used to spot beats
  let lastBeat = -1;
  const beatTimes = [];    // beat times from the last few seconds
  let candidate = 'chill', candidateTime = 0; // mood waiting to take over

  const state = {
    bass: 0, mid: 0, treble: 0, // 0..1, smoothed
    beat: 0,                    // jumps to 1 on a beat, then fades
    swell: 0, breath: 0,        // very slow bass and beat, so the visuals breathe
    energy: 0, brightness: 0, beatRate: 0, // slow stats behind the mood
    mood: 'chill',
    colors: MOODS.chill.map((c) => [...c]),
    phase: 0,                   // animation clock: runs faster when the music is louder
  };

  /** Call once per frame. freq = analyser bins, dt = seconds since last frame. */
  function update(freq, dt, sensitivity = 1) {
    time += dt;
    const level = (band) => Math.min(1, average(freq, ranges[band]) * sensitivity);
    const bass = level('bass');
    const mid = level('mid');
    const treble = level('treble');

    // Display values: eased in and out so the visuals breathe instead of flicker.
    for (const [key, v] of [['bass', bass], ['mid', mid], ['treble', treble]]) {
      state[key] = approach(state[key], v, dt, v > state[key] ? 0.12 : 0.5);
    }

    // Beat = bass clearly above its recent average. Minimum gap of 0.25 s (240 bpm max).
    bassAvg = approach(bassAvg, bass, dt, 0.4);
    if (bass > 0.3 && bass > bassAvg * 1.2 && time - lastBeat > 0.25) {
      lastBeat = time;
      beatTimes.push(time);
      state.beat = 1;
    }
    state.beat = approach(state.beat, 0, dt, 0.5);

    // Breathing versions for the visuals: they rise and fall over a second or two instead of pulsing.
    state.swell = approach(state.swell, bass, dt, 1.5);
    state.breath = approach(state.breath, state.beat, dt, 1.2);
    while (beatTimes.length && time - beatTimes[0] > 6) beatTimes.shift();

    // Slow stats (several seconds), so the mood follows song sections, not single drum hits.
    state.energy = approach(state.energy, (bass + mid + treble) / 3, dt, 3);
    state.brightness = approach(state.brightness, treble / (bass + treble + 1e-6), dt, 3);
    state.beatRate = beatTimes.length / Math.min(6, Math.max(1, time));

    // Mood only switches once the new one has held for 2 s, so the colors don't flip back and forth.
    const next = classifyMood(state);
    if (next !== candidate) { candidate = next; candidateTime = 0; }
    candidateTime += dt;
    if (candidateTime > 2) state.mood = candidate;

    // Palette glides toward the mood's colors over several seconds.
    MOODS[state.mood].forEach((target, i) => {
      for (let c = 0; c < 3; c++) state.colors[i][c] = approach(state.colors[i][c], target[c], dt, 3.5);
    });

    state.phase += dt * (0.2 + state.energy * 0.5);
    return state;
  }

  return { state, update };
}
