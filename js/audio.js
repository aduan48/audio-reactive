// Audio capture: turns a media stream into frequency data we can read every frame.

// Turn off voice processing so music isn't squashed or filtered.
const RAW_AUDIO = { echoCancellation: false, noiseSuppression: false, autoGainControl: false };

/**
 * Ask the browser for audio.
 *  - 'system': screen/tab share with audio (Chrome shows a picker)
 *  - 'input' : an input device, e.g. the BlackHole loopback or the mic
 */
async function getStream(source) {
  if (source === 'system') {
    const stream = await navigator.mediaDevices.getDisplayMedia({
      video: true,            // required by the API, but we throw the video away
      audio: RAW_AUDIO,
      systemAudio: 'include', // offers "Share system audio" in Chrome
    });
    stream.getVideoTracks().forEach((t) => t.stop());
    if (stream.getAudioTracks().length === 0) {
      throw new Error('No audio was shared. Try again and tick "Share system audio" / "Share tab audio" in the picker.');
    }
    return stream;
  }
  return navigator.mediaDevices.getUserMedia({ audio: RAW_AUDIO });
}

/** Start capturing. Returns an object with read() -> Uint8Array of 0..255 per frequency bin. */
export async function startAudio(source) {
  const stream = await getStream(source);
  const ctx = new AudioContext();
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 2048;             // 1024 frequency bins
  analyser.smoothingTimeConstant = 0.75;

  // Analyser only. Not connected to the speakers, so you don't hear it twice.
  ctx.createMediaStreamSource(stream).connect(analyser);

  const bins = new Uint8Array(analyser.frequencyBinCount);
  return {
    sampleRate: ctx.sampleRate,
    binCount: analyser.frequencyBinCount,
    read() {
      analyser.getByteFrequencyData(bins);
      return bins;
    },
  };
}
