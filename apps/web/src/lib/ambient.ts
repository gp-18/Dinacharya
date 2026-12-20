/**
 * Background sounds for Focus mode (SPEC 3.14), made with WebAudio because the
 * app ships no audio files: rain (filtered white noise), café (low brown-noise
 * murmur with the odd cup clink) and lo-fi (a slow soft chord loop over hiss).
 */

export type Sound = "off" | "rain" | "cafe" | "lofi";

export const SOUNDS: readonly { value: Sound; label: string }[] = [
  { value: "off", label: "Off" },
  { value: "rain", label: "Rain" },
  { value: "cafe", label: "Café" },
  { value: "lofi", label: "Lo-fi" },
];

const KEY = "dinacharya.focus.sound";

export function loadSound(): Sound {
  try {
    const raw = localStorage.getItem(KEY);
    return SOUNDS.some((s) => s.value === raw) ? (raw as Sound) : "off";
  } catch {
    return "off";
  }
}

export function saveSound(sound: Sound) {
  try {
    localStorage.setItem(KEY, sound);
  } catch {
    // Private mode: the choice just isn't remembered.
  }
}

function noise(ctx: AudioContext, brown: boolean): AudioBufferSourceNode {
  const buffer = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let last = 0;
  for (let i = 0; i < data.length; i++) {
    const white = Math.random() * 2 - 1;
    if (brown) {
      last = (last + 0.02 * white) / 1.02;
      data[i] = last * 3.5;
    } else data[i] = white;
  }
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.loop = true;
  return source;
}

function filter(ctx: AudioContext, type: BiquadFilterType, frequency: number): BiquadFilterNode {
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = frequency;
  return f;
}

function tone(ctx: AudioContext, out: AudioNode, freq: number, at: number, length: number, peak: number, type: OscillatorType = "sine") {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(peak, at + Math.min(0.6, length / 3));
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
  osc.connect(gain).connect(out);
  osc.start(at);
  osc.stop(at + length + 0.05);
}

// A gentle ii-V-I-vi loop (Hz), one chord every 2.4 s.
const CHORDS = [
  [293.66, 349.23, 440.0, 523.25],
  [196.0, 246.94, 293.66, 349.23],
  [261.63, 329.63, 392.0, 493.88],
  [220.0, 261.63, 329.63, 392.0],
];

/** Start a sound; returns a function that stops it and frees the audio device. */
export function playAmbient(sound: Exclude<Sound, "off">): () => void {
  const ctx = new AudioContext();
  const master = ctx.createGain();
  master.gain.value = 0.0001;
  master.gain.exponentialRampToValueAtTime(0.12, ctx.currentTime + 1.5); // fade in
  master.connect(ctx.destination);
  const timers: ReturnType<typeof setInterval>[] = [];

  if (sound === "rain") {
    const src = noise(ctx, false);
    src.connect(filter(ctx, "highpass", 500)).connect(filter(ctx, "lowpass", 4500)).connect(master);
    src.start();
  } else if (sound === "cafe") {
    const src = noise(ctx, true);
    src.connect(filter(ctx, "lowpass", 900)).connect(master);
    src.start();
    timers.push(
      setInterval(() => {
        if (Math.random() < 0.35) tone(ctx, master, 1800 + Math.random() * 1400, ctx.currentTime, 0.35, 0.05, "triangle");
      }, 1500),
    );
  } else {
    const hiss = noise(ctx, false);
    const hissGain = ctx.createGain();
    hissGain.gain.value = 0.04;
    hiss.connect(filter(ctx, "lowpass", 1500)).connect(hissGain).connect(master);
    hiss.start();
    let step = 0;
    const play = () => {
      const chord = CHORDS[step++ % CHORDS.length];
      chord.forEach((f, i) => tone(ctx, master, f, ctx.currentTime + i * 0.04, 2.6, 0.12, i ? "sine" : "triangle"));
    };
    play();
    timers.push(setInterval(play, 2400));
  }

  return () => {
    timers.forEach(clearInterval);
    void ctx.close().catch(() => {});
  };
}
