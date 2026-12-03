# Audio Reactive

A full-screen WebGL visualizer that reacts to whatever your Mac is playing. Colors shift with the music's mood: calm, dreamy, groovy, hype or bright.

Plain HTML, JS and GLSL. Nothing to install and no build step.

## Run it

```sh
./start.sh
```

This starts a small local server at http://localhost:8000 and opens it in your browser. **Use Google Chrome** for the best audio-capture support. Press `Ctrl+C` in the terminal to stop it.

(If you'd rather do it by hand: `python3 -m http.server 8000`, then open http://localhost:8000. Opening `index.html` directly won't work, because browsers block audio capture and JS modules on `file://` pages.)

## Getting your Mac's audio in

Browsers can't listen to system audio without your permission, so there are two ways in:

### Option A: Share screen / tab audio (no installs)
1. Click **Share screen / tab audio**.
2. In Chrome's picker, choose one of these:
   - **Entire Screen** and turn on **Share system audio**. This captures all Mac audio (Spotify app, Apple Music, etc.) and needs macOS 14.2+ and a recent Chrome.
   - **A Chrome Tab** (e.g. YouTube or Spotify Web) and turn on **Share tab audio**. This always works.
3. The screen video is thrown away right away. Only the audio is used.

### Option B: BlackHole loopback (works with any app, any browser)
1. Install [BlackHole 2ch](https://existential.audio/blackhole/) (free): `brew install blackhole-2ch`
2. Open **Audio MIDI Setup**, click **+**, choose **Create Multi-Output Device**, and tick both your speakers/headphones and **BlackHole 2ch**.
3. In **System Settings → Sound → Output**, select that Multi-Output Device. You'll still hear everything.
4. In the visualizer, click **Audio input** and pick **BlackHole 2ch** in Chrome's microphone prompt. To change it later, click the mic icon in the address bar.

(Option B with your normal microphone also works and reacts to the room.)

## Controls

| Key | Action |
|-----|--------|
| `F` or double-click | Toggle fullscreen (takes over the whole display) |
| `H` | Show/hide the song analytics card (bottom left) |
| `↑` / `↓` | Sensitivity up/down, if visuals are too calm or always maxed out |

## How the "vibe" works

`js/vibe.js` splits the sound into **bass** (20–150 Hz), **mid** (150–2000 Hz) and **treble** (2–12 kHz), then tracks:

- **energy**: overall loudness, averaged over a few seconds
- **brightness**: how much treble there is compared with bass
- **beats/sec**: kick-drum hits detected over the last 6 seconds

Those choose a mood, and the palette fades to that mood's colors over about 2 seconds:

| Mood | When | Colors |
|------|------|--------|
| chill | quiet, warm | deep blues |
| dreamy | quiet, airy | lavender / pink |
| groovy | medium, bass-heavy | magenta / orange |
| hype | loud and lots of beats | red / gold |
| bright | loud and treble-heavy | teal / lime |

The look is a calm mesh gradient: large soft fields of color that drift and melt into each other, like light through frosted glass. The music only makes it breathe. Bass swells the color fields, beats bloom soft light, mids stir the flow, and treble lifts a sheen across the top. Moods switch only after holding for 2 seconds, and colors glide over several seconds. The analytics card in the bottom left shows the mood, live levels and an estimated BPM.

**Tuning:** the thresholds are at the top of `js/vibe.js` (`QUIET_ENERGY`, `HYPE_ENERGY`, `HYPE_BEATS`, `BRIGHT`). Play a song and watch the analytics card (a full bar = 1.0), then adjust. Palettes are in `MOODS` in the same file.

## Files

```
index.html           page layout: canvas, start screen, analytics card
style.css            styling
start.sh             starts the local server and opens the browser
js/main.js           WebGL setup, buttons, keyboard, frame loop
js/audio.js          audio capture (screen/tab share or input device) -> frequency data
js/vibe.js           bands, beat detection, mood + color palette
shaders/visual.frag  the visuals (GLSL fragment shader, runs per pixel)
test/vibe.test.mjs   self-check for the mood logic: node test/vibe.test.mjs
```

## Troubleshooting

- **Music is playing but nothing moves:** you probably didn't tick "Share system/tab audio". Reload and try again, or use Option B.
- **Visuals are dim or always maxed out:** use `↑` / `↓` to change sensitivity (shown on the analytics card).
- **Laggy on a big display:** lower the `1.5` pixel-ratio cap in `resize()` in `js/main.js` to `1`.
- **Didn't go fullscreen automatically:** press `F`. Browsers block it if the share picker took a few seconds.
