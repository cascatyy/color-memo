const STORAGE_KEY = 'colormemo-sfx';
let enabled = readPreference();
let audio: AudioContext | undefined;
let noiseBuffer: AudioBuffer | undefined;

function readPreference() {
  try { return localStorage.getItem(STORAGE_KEY) === 'true'; }
  catch { return false; }
}

export function isSfxEnabled(): boolean {
  return enabled;
}

export function setSfxEnabled(value: boolean): void {
  enabled = value;
  try { localStorage.setItem(STORAGE_KEY, String(value)); }
  catch { /* The preference still applies for the session. */ }
}

export function primeSfx(): void {
  if (!enabled) return;
  try {
    audio ??= new AudioContext();
    if (audio.state !== 'running') void audio.resume().catch(() => {});
  } catch { /* Audio is optional on browsers without Web Audio. */ }
}

function play(sound: (ctx: AudioContext, start: number) => void) {
  if (!enabled) return;
  primeSfx();
  const ctx = audio;
  if (!ctx) return;
  if (ctx.state !== 'running') {
    void ctx.resume().then(() => { if (enabled) sound(ctx, ctx.currentTime); }).catch(() => {});
  } else {
    sound(ctx, ctx.currentTime);
  }
}

function noise(ctx: AudioContext, time: number, duration: number, type: BiquadFilterType, hz: number, level: number) {
  if (!noiseBuffer) {
    noiseBuffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 0.12), ctx.sampleRate);
    const samples = noiseBuffer.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
  }
  const source = ctx.createBufferSource();
  source.buffer = noiseBuffer;
  const filter = ctx.createBiquadFilter();
  filter.type = type;
  filter.frequency.value = hz;
  filter.Q.value = type === 'bandpass' ? 1.4 : 0.45;
  source.connect(filter).connect(envelope(ctx, time, duration, level));
  source.start(time, Math.random() * 0.02, duration);
}

function envelope(ctx: AudioContext, time: number, duration: number, level: number) {
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, time);
  gain.gain.linearRampToValueAtTime(level, time + 0.0015);
  gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);
  gain.connect(ctx.destination);
  return gain;
}

function click(ctx: AudioContext, time: number, duration: number, high: number, low: number, level: number) {
  const triangle = ctx.createOscillator();
  triangle.type = 'triangle';
  triangle.frequency.setValueAtTime(high, time);
  triangle.frequency.exponentialRampToValueAtTime(low, time + duration);
  triangle.connect(envelope(ctx, time, duration, level));
  triangle.start(time);
  triangle.stop(time + duration);
}

export function playDetentTick(pitch = 1): void {
  const ratio = Number.isFinite(pitch) ? Math.max(0.5, Math.min(2, pitch)) : 1;
  play((ctx, time) => {
    noise(ctx, time, 0.014, 'bandpass', 2600 * ratio, 0.05);
    click(ctx, time, 0.014, 820 * ratio, 110 * ratio, 0.022);
  });
}

export function playShutterClack(): void {
  play((ctx, time) => {
    noise(ctx, time, 0.033, 'bandpass', 1900, 0.12);
    click(ctx, time, 0.038, 340, 66, 0.064);
    noise(ctx, time + 0.072, 0.025, 'bandpass', 2900, 0.09);
    click(ctx, time + 0.072, 0.029, 520, 92, 0.04);
  });
}

export function playPaperSlap(): void {
  play((ctx, time) => {
    noise(ctx, time, 0.07, 'lowpass', 1150, 0.11);
    click(ctx, time, 0.044, 115, 52, 0.019);
  });
}
