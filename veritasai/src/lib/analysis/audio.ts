import { fft } from '../fft';
import { fmt, mean, median, percentile, ramp, std } from '../math';
import type { Signal } from '../types';
import { canvasFrom } from './pixels';
import { mk } from './image';

export interface AudioAnalysis {
  signals: Signal[];
  spectrogram?: string;
  /** RMS envelope at 100 Hz */
  env: Float32Array;
  sampleRate: number;
  duration: number;
  channels: number;
  contentRate?: number;
}

const FR = 1024;

/** WAV header sample-rate (the *container* rate) when available. */
function wavRate(buf: ArrayBuffer): number | undefined {
  const dv = new DataView(buf);
  if (buf.byteLength < 44 || dv.getUint32(0) !== 0x52494646 || dv.getUint32(8) !== 0x57415645) return undefined;
  return dv.getUint32(24, true);
}

export async function decodeAudio(buf: ArrayBuffer): Promise<AudioBuffer | null> {
  const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  const ctx = new AC();
  try {
    return await ctx.decodeAudioData(buf.slice(0));
  } catch {
    return null;
  } finally {
    void ctx.close();
  }
}

/** Autocorrelation pitch tracker (returns f0 Hz or 0 when unvoiced) + periodicity. */
function pitch(frame: Float32Array, fs: number): { f0: number; per: number } {
  const n = frame.length;
  const minLag = Math.floor(fs / 400), maxLag = Math.min(n - 1, Math.floor(fs / 70));
  let e0 = 0;
  for (let i = 0; i < n; i++) e0 += frame[i] * frame[i];
  if (e0 < 1e-7) return { f0: 0, per: 0 };
  let best = 0, bl = 0;
  const ac: number[] = [];
  for (let lag = minLag; lag <= maxLag; lag++) {
    let s = 0, e1 = 0;
    for (let i = 0; i + lag < n; i++) { s += frame[i] * frame[i + lag]; e1 += frame[i + lag] * frame[i + lag]; }
    const v = s / Math.sqrt(e0 * e1 + 1e-12);
    ac.push(v);
    if (v > best) { best = v; bl = lag; }
  }
  if (best < 0.55) return { f0: 0, per: best };
  // prefer the first strong peak (octave-error guard) and refine parabolically
  const i0 = bl - minLag;
  let k = i0;
  for (let i = 1; i < ac.length - 1; i++) if (ac[i] > ac[i - 1] && ac[i] >= ac[i + 1] && ac[i] > best * 0.92) { k = i; break; }
  const a = ac[k - 1] ?? ac[k], b = ac[k], c = ac[k + 1] ?? ac[k];
  const den = a - 2 * b + c;
  const off = den ? (0.5 * (a - c)) / den : 0;
  return { f0: fs / (k + minLag + off), per: best };
}

export function analyzeAudio(ab: AudioBuffer, containerRate?: number): AudioAnalysis {
  const fs = ab.sampleRate;
  const ch0 = ab.getChannelData(0);
  const x = ab.numberOfChannels > 1 ? (() => { const c1 = ab.getChannelData(1); const m = new Float32Array(ch0.length); for (let i = 0; i < m.length; i++) m[i] = (ch0[i] + c1[i]) / 2; return m; })() : ch0;
  const dur = ab.duration;
  const signals: Signal[] = [];
  const a = 'audio' as const;

  // RMS envelope at 100 Hz
  const hop = Math.round(fs / 100);
  const nEnv = Math.floor(x.length / hop);
  const env = new Float32Array(nEnv);
  for (let i = 0; i < nEnv; i++) { let s = 0; for (let j = 0; j < hop; j++) { const v = x[i * hop + j]; s += v * v; } env[i] = Math.sqrt(s / hop); }
  const envMax = percentile(Array.from(env), 0.98) + 1e-9;
  const dbOf = (v: number) => 20 * Math.log10(v + 1e-9);

  // Long-term average spectrum + spectrogram
  const nFrames = Math.max(1, Math.floor((x.length - FR) / (FR / 2)));
  const maxCols = 480, stride = Math.max(1, Math.floor(nFrames / maxCols));
  const bins = FR / 2;
  const ltas = new Float64Array(bins);
  let used = 0;
  const [cv, cx] = canvasFrom(Math.min(maxCols, Math.ceil(nFrames / stride)), 200);
  const img = cx.createImageData(cv.width, cv.height);
  const re = new Float64Array(FR), im = new Float64Array(FR);
  const hann = new Float64Array(FR); for (let i = 0; i < FR; i++) hann[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / FR);
  let col = 0;
  for (let f = 0; f < nFrames; f++) {
    const o = f * (FR / 2);
    let e = 0;
    for (let i = 0; i < FR; i++) { re[i] = x[o + i] * hann[i]; im[i] = 0; e += x[o + i] * x[o + i]; }
    fft(re, im);
    const active = Math.sqrt(e / FR) > envMax * 0.05;
    if (active) { for (let k = 0; k < bins; k++) ltas[k] += re[k] * re[k] + im[k] * im[k]; used++; }
    if (f % stride === 0 && col < cv.width) {
      for (let py = 0; py < cv.height; py++) {
        const k = Math.min(bins - 1, Math.floor(((cv.height - 1 - py) / cv.height) * bins));
        const db = 10 * Math.log10(re[k] * re[k] + im[k] * im[k] + 1e-12);
        const t = Math.min(1, Math.max(0, (db + 20) / 80));
        const p = (py * cv.width + col) * 4;
        img.data[p] = 255 * Math.min(1, t * 1.6); img.data[p + 1] = 255 * Math.max(0, Math.min(1, t * 1.3 - 0.25)); img.data[p + 2] = 255 * (0.35 + 0.65 * Math.min(1, t * 2)) * (t > 0.8 ? 0.3 : 1); img.data[p + 3] = 255;
      }
      col++;
    }
  }
  cx.putImageData(img, 0, 0);
  const spectrogram = cv.toDataURL('image/png');

  // ---- spectral cut-off: find the steepest "cliff" in the long-term spectrum (drop between adjacent 400 Hz bands)
  const ldb = Array.from(ltas, (v) => 10 * Math.log10(v / Math.max(1, used) + 1e-12));
  const binHz = fs / FR;
  const effNyq = containerRate ? Math.min(containerRate, fs) / 2 : fs / 2;
  const bandAvg = (f0: number, f1: number) => mean(ldb.slice(Math.max(0, Math.round(f0 / binHz)), Math.max(1, Math.round(f1 / binHz))));
  let cliffHz = 0, cliffDrop = 0;
  for (let fc = 2800; fc + 400 <= effNyq * 0.985 && fc + 400 < fs / 2; fc += 100) {
    const d = bandAvg(fc - 400, fc) - bandAvg(fc, fc + 400);
    if (d > cliffDrop) { cliffDrop = d; cliffHz = fc; }
  }
  const narrowSource = containerRate ? containerRate <= 12000 : false;
  if (used < 20 || fs < 16000 || narrowSource) {
    signals.push(mk('audio.cutoff', 0.5, narrowSource ? 0.05 : 0, 'info', narrowSource ? `source rate ${containerRate} Hz (narrow-band)` : `${fs} Hz`, 'ex.audioNarrow', narrowSource, a));
  } else if (cliffDrop >= 18 && cliffHz <= 4400) {
    signals.push(mk('audio.cutoff', 0.46, 0.08, 'info', `band edge ≈ ${fmt(cliffHz / 1000, 1)} kHz (${fmt(cliffDrop, 0)} dB) — telephone-band source`, 'ex.audioNarrow', true, a));
  } else if (cliffDrop >= 18 && cliffHz < 14000) {
    const cl = ramp(cliffDrop, 18, 42);
    signals.push(mk('audio.cutoff', 0.52 + 0.4 * cl, 0.4, cl > 0.6 ? 'high' : 'medium',
      `cliff at ${fmt(cliffHz / 1000, 1)} kHz: −${fmt(cliffDrop, 0)} dB within 800 Hz · Nyquist ${fmt(fs / 2000, 1)} kHz`, 'ex.audioCutoff', true, a));
  } else if (cliffDrop >= 18) {
    signals.push(mk('audio.cutoff', 0.42, 0.12, 'info', `codec low-pass ≈ ${fmt(cliffHz / 1000, 1)} kHz (−${fmt(cliffDrop, 0)} dB)`, 'ex.audioFull', true, a));
  } else {
    signals.push(mk('audio.cutoff', 0.3, 0.25, 'info', `no spectral cliff (max −${fmt(cliffDrop, 0)} dB / 800 Hz)`, 'ex.audioFull', true, a));
  }

  // ---- pitch dynamics
  const win = Math.round(fs * 0.04), step = Math.round(fs * 0.01);
  const f0s: number[] = [];
  const dec = Math.max(1, Math.floor(fs / 16000));
  for (let o = 0; o + win < x.length && f0s.length < 6000; o += step * 2) {
    const fr = new Float32Array(Math.floor(win / dec));
    for (let i = 0; i < fr.length; i++) fr[i] = x[o + i * dec];
    const e = Math.sqrt(mean(Array.from(fr, (v) => v * v)));
    if (e < envMax * 0.12) continue;
    const p = pitch(fr, fs / dec);
    if (p.f0 > 0) f0s.push(p.f0);
  }
  if (f0s.length >= 40 && dur >= 1.5) {
    const st = f0s.map((f) => 12 * Math.log2(f / median(f0s)));
    const sd = std(st);
    const d1: number[] = [];
    for (let i = 1; i < f0s.length; i++) d1.push(Math.abs(f0s[i] - f0s[i - 1]) / f0s[i - 1]);
    const jit = median(d1);
    const flat = Math.max(ramp(sd, 1.6, 0.35), ramp(jit, 0.006, 0.0008));
    signals.push(mk('audio.pitch', 0.2 + 0.72 * flat, 0.5 * ramp(f0s.length, 30, 120), flat > 0.6 ? 'high' : flat > 0.3 ? 'medium' : 'info',
      `f0 ≈ ${fmt(median(f0s), 0)} Hz · σ = ${fmt(sd, 2)} st · cycle jitter ${fmt(jit * 100, 2)}%`, flat > 0.3 ? 'ex.pitchFlat' : 'ex.pitchNatural', true, a));
  } else {
    signals.push(mk('audio.pitch', 0.5, 0, 'info', `${f0s.length} voiced frames`, 'ex.audioNoVoice', false, a));
  }

  // ---- pauses, noise floor, room tone
  let digital = 0, quiet = 0, runs = 0, run = 0, runDigital = 0;
  const quietDb: number[] = [];
  const thr = envMax * 0.04;
  for (let i = 0; i < nEnv; i++) {
    if (env[i] < thr) { run++; quiet++; quietDb.push(dbOf(env[i])); if (env[i] < 3e-5) { digital++; runDigital++; } }
    else { if (run >= 15) { runs++; } run = 0; runDigital = 0; }
  }
  if (run >= 15) runs++;
  void runDigital;
  if (quiet > 40 && runs >= 2) {
    const dFrac = digital / quiet;
    const floorDb = median(quietDb);
    const sNo = Math.max(ramp(dFrac, 0.4, 0.9), ramp(-floorDb, 78, 95) * 0.8);
    signals.push(mk('audio.roomtone', 0.27 + 0.65 * sNo, 0.4, sNo > 0.6 ? 'high' : sNo > 0.3 ? 'medium' : 'info',
      `${runs} pauses · digital silence ${fmt(dFrac * 100, 0)}% · pause floor ${fmt(floorDb, 0)} dBFS`, sNo > 0.3 ? 'ex.roomToneNone' : 'ex.roomToneOk', true, a));
  } else {
    signals.push(mk('audio.roomtone', 0.5, 0, 'info', 'no pauses found', 'ex.audioNoPause', false, a));
  }

  // ---- dynamics: syllabic modulation
  const act = Array.from(env).filter((v) => v > envMax * 0.1);
  if (act.length > 150) {
    const cvEnv = std(act) / (mean(act) + 1e-9);
    const cr = ramp(cvEnv, 0.35, 0.12);
    signals.push(mk('audio.dynamics', 0.35 + 0.5 * cr, 0.15, 'info', `envelope CV = ${fmt(cvEnv, 2)}`, cr > 0.3 ? 'ex.dynFlat' : 'ex.dynOk', true, a));
  }
  return { signals, spectrogram, env, sampleRate: fs, duration: dur, channels: ab.numberOfChannels, contentRate: containerRate };
}

export { wavRate };
