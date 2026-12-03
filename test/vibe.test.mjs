// Quick self-check for the mood logic. Run: node test/vibe.test.mjs
import assert from 'node:assert/strict';
import { classifyMood, createVibe, MOODS } from '../js/vibe.js';

// classifyMood rules
assert.equal(classifyMood({ energy: 0.1, brightness: 0.2, beatRate: 0 }), 'chill');
assert.equal(classifyMood({ energy: 0.1, brightness: 0.6, beatRate: 0 }), 'dreamy');
assert.equal(classifyMood({ energy: 0.7, brightness: 0.3, beatRate: 2 }), 'hype');
assert.equal(classifyMood({ energy: 0.4, brightness: 0.6, beatRate: 0 }), 'bright');
assert.equal(classifyMood({ energy: 0.4, brightness: 0.3, beatRate: 0 }), 'groovy');

// Simulate audio: 48 kHz, 1024 bins (same as the browser's analyser), 60 fps.
const BINS = 1024, HZ_PER_BIN = 24000 / BINS, DT = 1 / 60;
const spectrum = (bass, mid, treble) => Uint8Array.from({ length: BINS }, (_, i) => {
  const hz = i * HZ_PER_BIN;
  return Math.round(255 * (hz < 150 ? bass : hz < 2000 ? mid : treble));
});

// Silence stays chill, with the chill palette and no beats.
let vibe = createVibe(48000, BINS);
for (let i = 0; i < 600; i++) vibe.update(spectrum(0, 0, 0), DT);
assert.equal(vibe.state.mood, 'chill');
assert.equal(vibe.state.beatRate, 0);
assert.ok(Math.abs(vibe.state.colors[1][2] - MOODS.chill[1][2]) < 0.01);

// Loud music with a kick drum twice per second -> beats are detected -> hype.
vibe = createVibe(48000, BINS);
for (let i = 0; i < 60 * 10; i++) {
  const kick = i % 30 < 5; // 5 frames of kick every 0.5 s
  vibe.update(spectrum(kick ? 1 : 0.5, 0.7, 0.4), DT);
}
assert.ok(vibe.state.beatRate > 1.5 && vibe.state.beatRate < 2.5, `beatRate ${vibe.state.beatRate}`);
assert.equal(vibe.state.mood, 'hype');

console.log('vibe tests passed');
