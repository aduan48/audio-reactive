# Audio Reactive

A full-screen WebGL visualizer that reacts to whatever your Mac is playing. Colors shift with the music's mood: calm, dreamy, groovy, hype or bright.

Plain HTML, JS and GLSL. Nothing to install and no build step.

## Run it

```sh
./start.sh
```

This starts a small local server (`server.py`) at http://localhost:8000 and opens it in your browser. **Use Google Chrome** for the best audio-capture support. Press `Ctrl+C` in the terminal to stop it.

(If you'd rather do it by hand: `python3 server.py`, then open http://localhost:8000. Any static server also works, just without the song info. Opening `index.html` directly won't work, because browsers block audio capture and JS modules on `file://` pages.)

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
| `H` | Show/hide all widgets, for a clean screen |
| Mouse | A glowing orb with a trail follows it; click and drag to part the stars |
| `↑` / `↓` | Sensitivity up/down, if visuals are too calm or always maxed out |

## Widgets

- **Clock** (top left): time and date.
- **Song** (top right): title, artist, album, artwork and a progress bar for whatever the **Spotify** or **Apple Music** app is playing. `server.py` asks macOS directly (AppleScript), so there's no API key and nothing is sent anywhere. The only exception is an artwork lookup on Apple's public iTunes Search for Apple Music tracks. The first time, macOS asks whether Terminal may control Spotify/Music: click OK. When a new song starts, its title fades in at the center of the screen.
  - **On GitHub Pages** (https://aduan48.github.io/audio-reactive/) the song shows too, as long as `./start.sh` is running on your Mac: the hosted page asks `server.py` at `http://127.0.0.1:8000`. Chrome may ask once to allow the site to access devices on your local network: click Allow. `server.py` only answers your own Pages site (`ALLOWED_ORIGINS` at the top), so other websites can't see what you're playing.
  - Music playing in a browser tab (YouTube etc.) isn't identified. Doing that would need an audio-fingerprinting service like AudD or ACRCloud (paid API key, sends audio clips to their servers).
- **Analytics** (bottom left): mood, live levels and an estimated BPM.
- **To do** (right): type a task and press Enter. Click the circle to tick it off, click the text to edit it, hover and click × to delete. Saved in the browser, so it survives reloads.
- **Pomodoro** (bottom right): 25 min focus, 5 min break, and a 15 min break after every 4th round. A soft chime plays when time's up. It keeps counting across reloads.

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

The look is like gazing into a dark ocean at night: a slowly shifting background gradient, twinkling stars, a slit-scan light corridor (inspired by the Stargate sequence in *2001: A Space Odyssey*) rushing toward a glowing horizon, giant glows of mood-colored light drifting beneath the surface, and motes of light floating up, all seen through moving water with faint caustic light. Colorful orbs glide across beneath the surface at random times, each with its own color, size and path. The music makes it breathe rather than pulse: the visuals use slow versions of the bass and beat that rise and fall over a second or two. Mids stir the water, and treble makes the stars twinkle. Overall brightness is `EXPOSURE` in `shaders/visual.frag`. Moods switch only after holding for 2 seconds, and colors glide over several seconds. The analytics card in the bottom left shows the mood, live levels and an estimated BPM.

**Tuning:** the thresholds are at the top of `js/vibe.js` (`QUIET_ENERGY`, `HYPE_ENERGY`, `HYPE_BEATS`, `BRIGHT`). Play a song and watch the analytics card (a full bar = 1.0), then adjust. Palettes are in `MOODS` in the same file.

## Files

```
index.html           page layout: canvas, start screen, widgets
style.css            styling
start.sh             starts the local server and opens the browser
server.py            local server + /nowplaying (Spotify / Apple Music song info)
js/main.js           WebGL setup, buttons, keyboard, frame loop
js/audio.js          audio capture (screen/tab share or input device) -> frequency data
js/vibe.js           bands, beat detection, mood + color palette
js/study.js          to-do list and Pomodoro timer
shaders/visual.frag  the visuals (GLSL fragment shader, runs per pixel)
test/vibe.test.mjs   self-check for the mood logic: node test/vibe.test.mjs
```

## Troubleshooting

- **Music is playing but nothing moves:** you probably didn't tick "Share system/tab audio". Reload and try again, or use Option B.
- **Visuals are dim or always maxed out:** use `↑` / `↓` to change sensitivity (shown on the analytics card).
- **Laggy on a big display:** lower the `1.5` pixel-ratio cap in `resize()` in `js/main.js` to `1`.
- **Didn't go fullscreen automatically:** press `F`. Browsers block it if the share picker took a few seconds.
