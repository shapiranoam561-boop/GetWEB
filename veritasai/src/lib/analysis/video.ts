import { clamp, fmt, mean, median, percentile, ramp, std } from '../math';
import type { FrameSample, ProgressFn, Signal } from '../types';
import { detectFace, faceBox, faceStillSignals, faceVideoSignals, ovalOf, type FaceFrame } from './face';
import { mk } from './image';
import { canvasFrom, gauss, toGray, type Gray } from './pixels';

export interface VideoAnalysis {
  signals: Signal[];
  frames: FrameSample[];
  series: { label: string; values: number[] }[];
  width: number;
  height: number;
  duration: number;
  fps?: number;
  sampledFps: number;
  keyCanvas?: HTMLCanvasElement;
  /** two larger frames (middle + last) for margin OCR */
  ocrCanvases: HTMLCanvasElement[];
  /** fraction of sampled frames that decoded pixel-identical to the previous one (truncated file / frozen stream / still image) */
  repeatedFrames: number;
}

function seek(v: HTMLVideoElement, t: number): Promise<void> {
  return new Promise((res, rej) => {
    const done = () => { v.removeEventListener('seeked', done); clearTimeout(to); res(); };
    const to = setTimeout(() => { v.removeEventListener('seeked', done); rej(new Error('decode: seek')); }, 8000);
    v.addEventListener('seeked', done);
    v.currentTime = t;
  });
}

export function loadVideo(url: string, timeoutMs = 20000): Promise<HTMLVideoElement> {
  return new Promise((res, rej) => {
    const v = document.createElement('video');
    v.muted = true; v.preload = 'auto'; v.playsInline = true; v.crossOrigin = 'anonymous';
    const to = setTimeout(() => { v.removeAttribute('src'); rej(new Error('decode: timeout')); }, timeoutMs);
    v.onloadeddata = () => { clearTimeout(to); res(v); };
    v.onerror = () => { clearTimeout(to); rej(new Error('decode: codec')); };
    v.src = url;
    v.load();
  });
}

/** Streams recorded in the browser (MediaRecorder WebM) report an infinite duration until the end has been seeked once. */
async function resolveDuration(v: HTMLVideoElement): Promise<number> {
  if (isFinite(v.duration) && v.duration > 0) return v.duration;
  await new Promise<void>((res) => {
    const done = () => { v.removeEventListener('durationchange', done); clearTimeout(to); res(); };
    const to = setTimeout(done, 5000);
    v.addEventListener('durationchange', done);
    v.currentTime = 1e7;
  });
  return isFinite(v.duration) ? v.duration : 0;
}

interface MV { dx: number; dy: number; err: number }

/** 8×8 block matching, ±R search, on 160-px-wide luma. Returns per-block MVs + matched high-pass correlation. */
function blockMatch(a: Gray, b: Gray, R = 8, B = 8) {
  const { w, h } = a;
  const mvs: MV[] = [];
  const bw = Math.floor(w / B), bh = Math.floor(h / B);
  const hpA = highpass(a), hpB = highpass(b);
  let cNum = 0, cDa = 0, cDb = 0;
  const grid: { dx: number; dy: number; ok: boolean }[] = new Array(bw * bh);
  for (let by = 1; by < bh - 1; by++) for (let bx = 1; bx < bw - 1; bx++) {
    const x0 = bx * B, y0 = by * B;
    let best = Infinity, bdx = 0, bdy = 0, tex = 0;
    for (let y = 0; y < B; y++) for (let x = 0; x < B; x++) { const v = hpA[(y0 + y) * w + x0 + x]; tex += v * v; }
    for (let dy = -R; dy <= R; dy += 1) for (let dx = -R; dx <= R; dx += 1) {
      const xs = x0 + dx, ys = y0 + dy;
      if (xs < 0 || ys < 0 || xs + B > w || ys + B > h) continue;
      let sad = 0;
      for (let y = 0; y < B; y++) { const ra = (y0 + y) * w + x0, rb = (ys + y) * w + xs; for (let x = 0; x < B; x++) sad += Math.abs(a.data[ra + x] - b.data[rb + x]); }
      sad += (Math.abs(dx) + Math.abs(dy)) * 0.4; // prefer small motion on ties
      if (sad < best) { best = sad; bdx = dx; bdy = dy; }
    }
    const textured = tex / (B * B) > 2.0;
    grid[by * bw + bx] = { dx: bdx, dy: bdy, ok: textured };
    if (textured) {
      mvs.push({ dx: bdx, dy: bdy, err: best / (B * B) });
      for (let y = 0; y < B; y++) for (let x = 0; x < B; x++) {
        const va = hpA[(y0 + y) * w + x0 + x], vb = hpB[(y0 + bdy + y) * w + x0 + bdx + x];
        cNum += va * vb; cDa += va * va; cDb += vb * vb;
      }
    }
  }
  // MV-field incoherence: median |MV - mean of 4-neighbours|
  const inc: number[] = [];
  for (let by = 2; by < bh - 2; by++) for (let bx = 2; bx < bw - 2; bx++) {
    const c = grid[by * bw + bx];
    if (!c?.ok) continue;
    const nb = [grid[by * bw + bx - 1], grid[by * bw + bx + 1], grid[(by - 1) * bw + bx], grid[(by + 1) * bw + bx]].filter((n) => n?.ok);
    if (nb.length < 3) continue;
    inc.push(Math.hypot(c.dx - mean(nb.map((n) => n.dx)), c.dy - mean(nb.map((n) => n.dy))));
  }
  const mags = mvs.map((m) => Math.hypot(m.dx, m.dy));
  return {
    corr: cNum / Math.sqrt(cDa * cDb + 1e-9),
    motion: mags.length ? median(mags) : 0,
    incoherence: inc.length ? percentile(inc, 0.7) : 0,
    mcErr: mvs.length ? mean(mvs.map((m) => m.err)) : 0,
  };
}

function highpass(g: Gray): Float32Array {
  const bl = gauss(g.data, g.w, g.h, 1.4);
  const o = new Float32Array(g.data.length);
  for (let i = 0; i < o.length; i++) o[i] = g.data[i] - bl[i];
  return o;
}

function sharpness(g: Gray): number {
  const { data, w, h } = g; let s = 0, n = 0;
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; const l = 4 * data[i] - data[i - 1] - data[i + 1] - data[i - w] - data[i + w]; s += l * l; n++; }
  return Math.sqrt(s / n);
}

export async function analyzeVideo(
  url: string, progress: ProgressFn, env: ((t: number) => number) | null, useFace: boolean,
): Promise<VideoAnalysis> {
  progress('stage.decode', 3);
  const v = await loadVideo(url);
  const dur = await resolveDuration(v);
  const vw = v.videoWidth, vh = v.videoHeight;
  if (!vw || !vh || dur <= 0) throw new Error('decode: no-frames');
  // sampling plan: ~10 fps, capped at 90 frames
  const nFrames = clamp(Math.round(dur * 10), 8, 90);
  const times = Array.from({ length: nFrames }, (_, i) => Math.min(dur - 0.05, (i + 0.5) * (dur / nFrames)));
  const sampledFps = nFrames / dur;

  const faceScale = Math.min(1, 640 / vw);
  const fw = Math.round(vw * faceScale), fh = Math.round(vh * faceScale);
  const [fc, fx] = canvasFrom(fw, fh);
  const aw = 160, ah = Math.max(16, Math.round((160 * vh) / vw));
  const [, ax] = canvasFrom(aw, ah);
  const [tc, tx] = canvasFrom(96, Math.round((96 * vh) / vw) || 54);

  const grays: Gray[] = [];
  const frames: FrameSample[] = [];
  const faceFrames: FaceFrame[] = [];
  let keyCanvas: HTMLCanvasElement | undefined;
  let stillFace: Signal[] = [];
  const lum: number[] = [], sharp: number[] = [];
  for (let i = 0; i < nFrames; i++) {
    await seek(v, times[i]);
    fx.drawImage(v, 0, 0, fw, fh);
    ax.drawImage(v, 0, 0, aw, ah);
    tx.drawImage(v, 0, 0, tc.width, tc.height);
    const g = toGray(ax.getImageData(0, 0, aw, ah));
    grays.push(g);
    lum.push(mean(g.data));
    sharp.push(sharpness(g));
    const fs: FrameSample = { index: i, time: times[i], url: tc.toDataURL('image/jpeg', 0.7) };
    if (useFace) {
      const det = await detectFace(fc);
      faceFrames.push({ t: times[i], det });
      if (det) {
        fs.oval = ovalOf(det);
        if (!stillFace.length && i >= Math.floor(nFrames / 3)) {
          const gg = toGray(fx.getImageData(0, 0, fw, fh));
          const keep = fx.getImageData(0, 0, fw, fh);
          stillFace = faceStillSignals(det, gg, keep);
          const [kc, kx] = canvasFrom(fw, fh); kx.drawImage(fc, 0, 0); keyCanvas = kc;
          void faceBox;
        }
      }
    }
    frames.push(fs);
    progress('stage.frames', 6 + (i / nFrames) * 60);
  }

  const ocrCanvases: HTMLCanvasElement[] = [];
  for (const at of [dur * 0.5, Math.max(0, dur - 0.15)]) {
    try {
      await seek(v, at);
      const sc = Math.min(1, 1280 / vw);
      const [oc, ox] = canvasFrom(Math.round(vw * sc), Math.round(vh * sc));
      ox.drawImage(v, 0, 0, oc.width, oc.height);
      ocrCanvases.push(oc);
    } catch { /* ignore */ }
  }
  const signals: Signal[] = [];
  const t = 'temporal' as const;
  progress('stage.temporal', 70);

  // flicker (global luminance, 2nd difference), robust to slow exposure change
  const d2: number[] = [];
  for (let i = 1; i < lum.length - 1; i++) d2.push(Math.abs(lum[i + 1] - 2 * lum[i] + lum[i - 1]) / (mean(lum) + 1));
  const flick = median(d2) * 100;
  const sF = ramp(flick, 1.2, 3.5);
  signals.push(mk('temporal.flicker', 0.3 + 0.62 * sF, 0.5, sF > 0.6 ? 'high' : sF > 0.3 ? 'medium' : 'info', `median |Δ²L|/L = ${fmt(flick, 2)}% @${fmt(sampledFps, 1)}fps`, sF > 0.3 ? 'ex.flicker' : 'ex.flickerOk', true, t));

  // block matching between consecutive frames
  const corrs: number[] = [], motions: number[] = [], incs: number[] = [], errs: number[] = [];
  for (let i = 0; i + 1 < grays.length; i++) {
    const r = blockMatch(grays[i], grays[i + 1]);
    corrs.push(r.corr); motions.push(r.motion); incs.push(r.incoherence); errs.push(r.mcErr);
    if (i % 4 === 0) { progress('stage.temporal', 70 + (i / grays.length) * 22); await new Promise((r2) => setTimeout(r2, 0)); }
  }
  const corrM = median(corrs), incM = median(incs);
  const crawl = ramp(corrM, 0.55, 0.15);
  signals.push(mk('temporal.texture', 0.32 + 0.6 * crawl, 0.35, crawl > 0.6 ? 'high' : crawl > 0.3 ? 'medium' : 'info',
    `motion-compensated detail correlation r = ${fmt(corrM, 2)}`, crawl > 0.3 ? 'ex.textureCrawl' : 'ex.textureStable', true, t));
  const warp = ramp(incM, 2.0, 5.0);
  signals.push(mk('temporal.warp', 0.32 + 0.6 * warp, 0.25, warp > 0.6 ? 'high' : warp > 0.3 ? 'medium' : 'info',
    `motion-field incoherence = ${fmt(incM, 2)} px · median motion ${fmt(median(motions), 1)} px`, warp > 0.3 ? 'ex.warp' : 'ex.warpOk', true, t));

  // motion blur realism: sharpness should drop with motion
  const sMid = sharp.slice(0, -1);
  const mM = std(motions);
  if (sMid.length > 12 && mM > 0.6) {
    const ma = mean(motions), ms = mean(sMid);
    let num = 0, da = 0, db = 0;
    for (let i = 0; i < motions.length; i++) { num += (motions[i] - ma) * (sMid[i] - ms); da += (motions[i] - ma) ** 2; db += (sMid[i] - ms) ** 2; }
    const c = num / Math.sqrt(da * db + 1e-9);
    const bad = ramp(c, 0.1, 0.55);
    signals.push(mk('temporal.blur', 0.4 + 0.4 * bad, 0.18, 'info', `motion↔sharpness r = ${fmt(c, 2)}`, bad > 0.3 ? 'ex.blurOff' : 'ex.blurOk', true, t));
  }

  // face-derived signals
  if (useFace) {
    progress('stage.face', 94);
    signals.push(...faceVideoSignals(faceFrames, fw, fh, env));
    signals.push(...stillFace);
  }
  const series = [
    { label: 'luminance', values: lum },
    { label: 'motion', values: [0, ...motions] },
    { label: 'detail-corr', values: [1, ...corrs] },
  ];
  if (useFace) {
    series.push({ label: 'blink', values: faceFrames.map((f) => (f.det ? (f.det.blend.eyeBlinkLeft + f.det.blend.eyeBlinkRight) / 2 : 0)) });
    series.push({ label: 'jaw-open', values: faceFrames.map((f) => (f.det ? f.det.blend.jawOpen : 0)) });
  }
  let same = 0;
  for (let i = 1; i < grays.length; i++) {
    const a = grays[i - 1].data, b = grays[i].data;
    let d = 0;
    for (let k = 0; k < a.length && d === 0; k += 3) d += Math.abs(a[k] - b[k]);
    if (d === 0) same++;
  }
  const repeatedFrames = grays.length > 1 ? same / (grays.length - 1) : 0;
  return { signals, frames, series, width: vw, height: vh, duration: dur, sampledFps, keyCanvas, ocrCanvases, fps: undefined, repeatedFrames };
}
