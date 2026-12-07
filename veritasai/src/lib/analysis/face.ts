import { FaceLandmarker, FilesetResolver } from '@mediapipe/tasks-vision';
import { fmt, mean, median, ramp, std } from '../math';
import type { Signal } from '../types';
import { mk } from './image';
import { detailSigma, gauss, isSkin, rgbToYcc, sobelMag, type Gray } from './pixels';

export interface Lm { x: number; y: number; z: number }
export interface FaceDet { lm: Lm[]; blend: Record<string, number> }

const OVAL = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109];

let landmarkerP: Promise<FaceLandmarker | null> | null = null;
export function getLandmarker(): Promise<FaceLandmarker | null> {
  if (!landmarkerP) {
    landmarkerP = (async () => {
      try {
        const wasm = new URL('mediapipe/wasm', document.baseURI).href;
        const model = new URL('mediapipe/face_landmarker.task.txt', document.baseURI).href;
        const fileset = await FilesetResolver.forVisionTasks(wasm);
        return await FaceLandmarker.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: model, delegate: 'CPU' },
          runningMode: 'IMAGE', numFaces: 1, outputFaceBlendshapes: true,
          minFaceDetectionConfidence: 0.45, minFacePresenceConfidence: 0.45,
        });
      } catch (e) {
        console.warn('[VeritasAI] face landmarker unavailable', e);
        return null;
      }
    })();
  }
  return landmarkerP;
}

export async function detectFace(src: HTMLCanvasElement): Promise<FaceDet | null> {
  const lmk = await getLandmarker();
  if (!lmk) return null;
  const r = lmk.detect(src);
  if (!r.faceLandmarks.length) return null;
  const blend: Record<string, number> = {};
  for (const c of r.faceBlendshapes?.[0]?.categories ?? []) blend[c.categoryName] = c.score;
  return { lm: r.faceLandmarks[0], blend };
}

export const ovalOf = (d: FaceDet): [number, number][] => OVAL.map((i) => [d.lm[i].x, d.lm[i].y]);

export function faceBox(d: FaceDet, W: number, H: number) {
  let x0 = 1, y0 = 1, x1 = 0, y1 = 0;
  for (const i of OVAL) { const p = d.lm[i]; x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0, px: { x: x0 * W, y: y0 * H, w: (x1 - x0) * W, h: (y1 - y0) * H } };
}

const dist3 = (a: Lm, b: Lm, W: number, H: number) => Math.hypot((a.x - b.x) * W, (a.y - b.y) * H, (a.z - b.z) * W);

function pointInPoly(x: number, y: number, poly: [number, number][]) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Still-image facial signals. `g`/`rgb` are at the same (canvas) resolution as the landmarks' image. */
export function faceStillSignals(det: FaceDet, g: Gray, rgb: ImageData): Signal[] {
  const { w: W, h: H } = g;
  const out: Signal[] = [];
  const lm = det.lm;
  const fb = faceBox(det, W, H);
  const fw = dist3(lm[234], lm[454], W, H);
  const region = { x: fb.x, y: fb.y, w: fb.w, h: fb.h };
  const reliability = ramp(fw, 70, 220);

  // --- skin micro-texture on forehead + cheeks
  const patch = (idx: number, half: number) => detailSigma(g, lm[idx].x * W - half, lm[idx].y * H - half, half * 2, half * 2);
  const half = Math.max(5, fw * 0.06);
  const sig = [patch(205, half), patch(425, half), patch(151, half)].filter((v) => Number.isFinite(v));
  const skinSigma = sig.length ? mean(sig) : NaN;
  if (Number.isFinite(skinSigma)) {
    const plastic = ramp(skinSigma, 2.2, 0.7);
    out.push(mk('face.skin', 0.25 + 0.67 * plastic, 0.7 * reliability + 0.05, plastic > 0.6 ? 'high' : plastic > 0.3 ? 'medium' : 'info',
      `skin σ(detail) = ${fmt(skinSigma, 2)} · face ${Math.round(fw)}px`, plastic > 0.3 ? 'ex.skinSmooth' : 'ex.skinNatural', true, 'face', { ...region, label: 'skin' }));
  }

  // --- face vs. frame noise mismatch (blended / regenerated face)
  const smooth = gauss(g.data, W, H, 1.0);
  const grad = sobelMag({ data: gauss(g.data, W, H, 1.2), w: W, h: H });
  const oval = ovalOf(det);
  const outer = oval.map(([x, y]) => [fb.x + fb.w / 2 + (x - fb.x - fb.w / 2) * 1.35, fb.y + fb.h / 2 + (y - fb.y - fb.h / 2) * 1.35] as [number, number]);
  let sIn = 0, nIn = 0, sOut = 0, nOut = 0;
  const step = Math.max(1, Math.round(Math.max(W, H) / 700));
  for (let y = 1; y < H - 1; y += step) for (let x = 1; x < W - 1; x += step) {
    const i = y * W + x;
    if (grad[i] > 4.5 || g.data[i] < 14 || g.data[i] > 241) continue;
    const r = Math.abs(g.data[i] - smooth[i]);
    if (pointInPoly(x / W, y / H, oval)) { sIn += r; nIn++; }
    else if (!pointInPoly(x / W, y / H, outer)) { sOut += r; nOut++; }
  }
  if (nIn > 300 && nOut > 800) {
    const ratio = sIn / nIn / (sOut / nOut + 0.02);
    const mism = ramp(ratio, 0.9, 0.35);
    out.push(mk('face.noiseMismatch', 0.33 + 0.57 * mism, 0.7 * (0.4 + 0.6 * reliability), mism > 0.6 ? 'high' : mism > 0.3 ? 'medium' : 'info',
      `detail(face)/detail(scene) = ${fmt(ratio, 2)}`, mism > 0.3 ? 'ex.faceNoiseMismatch' : 'ex.faceNoiseOk', true, 'face', { ...region, label: 'face vs scene' }));
  }

  // --- eye catch-lights & iris geometry
  const iris = (c: number) => {
    const ctr = lm[c];
    const pts = [1, 2, 3, 4].map((k) => lm[c + k]);
    const r = mean(pts.map((p) => Math.hypot((p.x - ctr.x) * W, (p.y - ctr.y) * H)));
    return { cx: ctr.x * W, cy: ctr.y * H, r, a: dist3(pts[0], pts[2], W, H), b: dist3(pts[1], pts[3], W, H) };
  };
  const ir = [iris(468), iris(473)];
  if (Math.min(ir[0].r, ir[1].r) >= 3.2) {
    const hl = ir.map((e) => {
      let sx = 0, sy = 0, n = 0, mu = 0, k = 0;
      const R = Math.ceil(e.r);
      for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
        if (dx * dx + dy * dy > e.r * e.r) continue;
        const v = g.data[Math.round(e.cy + dy) * W + Math.round(e.cx + dx)];
        if (v === undefined) continue; mu += v; k++;
      }
      mu /= Math.max(1, k);
      for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
        if (dx * dx + dy * dy > e.r * e.r) continue;
        const v = g.data[Math.round(e.cy + dy) * W + Math.round(e.cx + dx)];
        if (v > mu + 55 && v > 170) { sx += dx; sy += dy; n++; }
      }
      return n >= 1 ? { x: sx / n / e.r, y: sy / n / e.r, n } : null;
    });
    const eyeRegion = (e: { cx: number; cy: number; r: number }) => ({ x: (e.cx - e.r * 2) / W, y: (e.cy - e.r * 1.6) / H, w: (e.r * 4) / W, h: (e.r * 3.2) / H, label: 'eye' });
    if (hl[0] && hl[1]) {
      const d = Math.hypot(hl[0].x - hl[1].x, hl[0].y - hl[1].y);
      const bad = ramp(d, 0.45, 1.1);
      out.push(mk('face.catchlight', 0.35 + 0.55 * bad, 0.45 * ramp(Math.min(ir[0].r, ir[1].r), 3.2, 9), bad > 0.6 ? 'high' : bad > 0.3 ? 'medium' : 'info',
        `catch-light offset Δ = ${fmt(d, 2)} iris-radii`, bad > 0.3 ? 'ex.catchlightMismatch' : 'ex.catchlightOk', true, 'face', eyeRegion(ir[0])));
    } else if (!hl[0] && !hl[1]) {
      out.push(mk('face.catchlight', 0.5, 0.05, 'info', 'no specular highlight resolved', 'ex.catchlightNone', true, 'face', eyeRegion(ir[0])));
    } else {
      out.push(mk('face.catchlight', 0.52, 0.06, 'info', 'highlight resolved in only one eye', 'ex.catchlightOne', true, 'face', eyeRegion(ir[hl[0] ? 0 : 1])));
    }
    const dA = (ir[0].a + ir[0].b) / 2, dB = (ir[1].a + ir[1].b) / 2;
    const asym = Math.abs(dA - dB) / Math.max(dA, dB);
    const round = Math.min(ir[0].a / ir[0].b, ir[0].b / ir[0].a, ir[1].a / ir[1].b, ir[1].b / ir[1].a);
    const bad = Math.max(ramp(asym, 0.1, 0.3), ramp(round, 0.82, 0.55));
    out.push(mk('face.iris', 0.4 + 0.5 * bad, 0.25 * ramp(Math.min(ir[0].r, ir[1].r), 3.2, 9), bad > 0.6 ? 'medium' : 'info',
      `iris Δ = ${fmt(asym * 100, 1)}% · roundness ${fmt(round, 2)}`, bad > 0.3 ? 'ex.irisAsym' : 'ex.irisOk', true, 'face', eyeRegion(ir[0])));
  }

  // --- canonical GAN-portrait alignment (FFHQ-style): StyleGAN-family face generators always emit a square frame with the
  // eyes level, centred at (0.50, 0.47) and ~0.25 W apart. Real photos almost never land there by chance (real FFHQ dataset
  // images do — so this cue alone can only make a verdict inconclusive; see fuse.ts).
  {
    const L = lm[468], R = lm[473];
    const mx = (L.x + R.x) / 2, my = (L.y + R.y) / 2, iod = Math.hypot((R.x - L.x) * W, (R.y - L.y) * H) / W;
    const roll = Math.abs(Math.atan2((R.y - L.y) * H, (R.x - L.x) * W) * 180 / Math.PI);
    const em = Math.hypot((lm[13].x - mx) * W, (lm[13].y - my) * H) / W;
    const square = Math.abs(W / H - 1) < 0.02;
    const fit = square && Math.abs(mx - 0.5) < 0.03 && my > 0.44 && my < 0.5 && iod > 0.21 && iod < 0.28 && roll < 4 && em > 0.21 && em < 0.31;
    out.push(mk('gen.alignment', fit ? 0.82 : 0.45, fit ? 0.5 : 0.08, fit ? 'medium' : 'info',
      `eyes (${fmt(mx, 2)}, ${fmt(my, 2)}) · spacing ${fmt(iod, 2)}W · roll ${fmt(roll, 1)}°${square ? ' · square frame' : ''}`,
      fit ? 'ex.alignGan' : 'ex.alignNatural', true, 'face', { x: mx - iod, y: my - iod * 0.6, w: iod * 2, h: iod * 1.2, label: 'alignment' }));
  }

  // --- lighting direction: face lateral gradient vs. background lateral gradient
  const lum = (idx: number) => {
    const p = lm[idx]; const x = Math.round(p.x * W), y = Math.round(p.y * H); const h = Math.max(3, Math.round(fw * 0.05));
    let s = 0, n = 0;
    for (let dy = -h; dy <= h; dy++) for (let dx = -h; dx <= h; dx++) { const v = g.data[(y + dy) * W + x + dx]; if (v !== undefined) { s += v; n++; } }
    return n ? s / n : NaN;
  };
  const faceLat = lum(425) - lum(205); // image-right cheek minus image-left cheek
  const bandL: number[] = [], bandR: number[] = [];
  for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) {
    const nx = x / W, ny = y / H;
    if (nx > fb.x - 0.04 && nx < fb.x + fb.w + 0.04 && ny > fb.y - 0.05 && ny < fb.y + fb.h + 0.2) continue;
    (nx < fb.x ? bandL : bandR).push(g.data[y * W + x]);
  }
  if (bandL.length > 400 && bandR.length > 400 && Number.isFinite(faceLat)) {
    const bgLat = mean(bandR) - mean(bandL);
    const both = Math.min(Math.abs(faceLat), Math.abs(bgLat));
    const opposed = faceLat * bgLat < 0 && both > 6 && Math.abs(faceLat) > 25;
    out.push(mk('face.lighting', opposed ? 0.7 : 0.45, opposed ? 0.22 : 0.1, opposed ? 'low' : 'info',
      `face lateral ${fmt(faceLat, 0)} · scene lateral ${fmt(bgLat, 0)}`, opposed ? 'ex.lightingMismatch' : 'ex.lightingOk', true, 'face', { ...region, label: 'lighting' }));
  }

  // --- face / neck texture & chroma continuity
  const fh = dist3(lm[10], lm[152], W, H);
  const nx = lm[152].x * W, ny = lm[152].y * H + fh * 0.33;
  const nh = Math.max(6, fh * 0.12);
  if (ny + nh < H - 2 && nx - nh > 0 && nx + nh < W) {
    let sk = 0, tot = 0, cb = 0, cr = 0;
    for (let y = Math.round(ny - nh); y < ny + nh; y++) for (let x = Math.round(nx - nh); x < nx + nh; x++) {
      const i = (y * W + x) * 4; const r = rgb.data[i], gg = rgb.data[i + 1], b = rgb.data[i + 2];
      tot++; if (isSkin(r, gg, b)) { sk++; const c = rgbToYcc(r, gg, b); cb += c.cb; cr += c.cr; }
    }
    if (sk / tot > 0.7) {
      cb /= sk; cr /= sk;
      let fcb = 0, fcr = 0, k = 0;
      for (const idx of [205, 425]) {
        const px = Math.round(lm[idx].x * W), py = Math.round(lm[idx].y * H);
        for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
          const i = ((py + dy) * W + px + dx) * 4; if (i < 0 || i >= rgb.data.length) continue;
          const c = rgbToYcc(rgb.data[i], rgb.data[i + 1], rgb.data[i + 2]); fcb += c.cb; fcr += c.cr; k++;
        }
      }
      fcb /= k; fcr /= k;
      const dChroma = Math.hypot(fcb - cb, fcr - cr);
      const nSig = detailSigma(g, nx - nh, ny - nh, nh * 2, nh * 2);
      const tr = Number.isFinite(nSig) && Number.isFinite(skinSigma) ? (skinSigma + 0.05) / (nSig + 0.05) : 1;
      const bad = Math.max(ramp(dChroma, 6, 16), ramp(tr, 0.6, 0.22));
      out.push(mk('face.neck', 0.4 + 0.5 * bad, 0.4 * (0.3 + 0.7 * reliability), bad > 0.6 ? 'high' : bad > 0.3 ? 'medium' : 'info',
        `ΔCbCr = ${fmt(dChroma, 1)} · texture ratio ${fmt(tr, 2)}`, bad > 0.3 ? 'ex.neckMismatch' : 'ex.neckOk', true, 'face', { x: (nx - nh * 2) / W, y: (ny - nh) / H, w: (nh * 4) / W, h: (nh * 2) / H, label: 'neck' }));
    }
  }
  return out;
}

export interface FaceFrame { t: number; det: FaceDet | null }

const geomDesc = (d: FaceDet, W: number, H: number) => {
  const l = d.lm;
  const eye = dist3(l[33], l[263], W, H);
  const mid = { x: (l[33].x + l[263].x) / 2, y: (l[33].y + l[263].y) / 2, z: (l[33].z + l[263].z) / 2 };
  return [
    dist3(l[129], l[358], W, H) / eye, dist3(l[61], l[291], W, H) / eye, dist3(mid, l[13], W, H) / eye,
    dist3(l[13], l[152], W, H) / eye, dist3(l[234], l[454], W, H) / eye, dist3(l[10], l[152], W, H) / eye,
  ];
};

/** Temporal facial signals from per-frame detections. `env(t)` returns audio RMS at time t (or null without audio). */
export function faceVideoSignals(frames: FaceFrame[], W: number, H: number, env: ((t: number) => number) | null): Signal[] {
  const out: Signal[] = [];
  const good = frames.filter((f) => f.det);
  const cover = good.length / Math.max(1, frames.length);
  if (good.length < 8 || cover < 0.4) return out;
  const dets = good.map((f) => f.det as FaceDet);
  const ts = good.map((f) => f.t);
  const fps = good.length / Math.max(0.1, ts[ts.length - 1] - ts[0]);

  // identity drift
  const desc = dets.map((d) => geomDesc(d, W, H));
  const cvs = desc[0].map((_, k) => { const a = desc.map((r) => r[k]); return std(a) / (mean(a) || 1); });
  const drift = mean(cvs);
  const sDrift = ramp(drift, 0.02, 0.06);
  out.push(mk('face.identity', 0.3 + 0.62 * sDrift, 0.6 * ramp(good.length, 8, 24), sDrift > 0.6 ? 'high' : sDrift > 0.3 ? 'medium' : 'info',
    `geometry CV = ${fmt(drift * 100, 1)}% over ${good.length} frames`, sDrift > 0.3 ? 'ex.identityDrift' : 'ex.identityStable', true, 'temporal'));

  // landmark micro-jitter
  const pts = [1, 33, 263, 61, 291, 152, 10, 133, 362];
  const jit: number[] = [];
  for (let k = 1; k < dets.length - 1; k++) {
    for (const p of pts) {
      for (const ax of ['x', 'y'] as const) {
        const a = dets[k - 1].lm[p][ax], b = dets[k].lm[p][ax], c = dets[k + 1].lm[p][ax];
        const base = (a + c) / 2;
        const fw = Math.hypot(dets[k].lm[234].x - dets[k].lm[454].x, dets[k].lm[234].y - dets[k].lm[454].y) || 0.2;
        jit.push(Math.abs(b - base) / fw);
      }
    }
  }
  const jm = median(jit);
  const sJ = ramp(jm, 0.004, 0.02);
  out.push(mk('face.jitter', 0.3 + 0.6 * sJ, 0.35 * ramp(good.length, 8, 24), sJ > 0.6 ? 'medium' : 'info',
    `median landmark residual = ${fmt(jm * 100, 2)}% of face width`, sJ > 0.3 ? 'ex.jitter' : 'ex.jitterOk', true, 'temporal'));

  // blinks
  const bl = dets.map((d) => (d.blend.eyeBlinkLeft + d.blend.eyeBlinkRight) / 2);
  const L = dets.map((d) => d.blend.eyeBlinkLeft), Rr = dets.map((d) => d.blend.eyeBlinkRight);
  let blinks = 0, open = true;
  for (const v of bl) { if (open && v > 0.55) { blinks++; open = false; } else if (!open && v < 0.3) open = true; }
  const span = ts[ts.length - 1] - ts[0];
  const perMin = (blinks / Math.max(1, span)) * 60;
  const wB = ramp(span, 4, 20) * ramp(fps, 3, 8) * 0.55;
  let sB = 0.3, key = 'ex.blinkOk';
  if (blinks === 0 && span >= 8) { sB = 0.55 + 0.25 * ramp(span, 8, 25); key = 'ex.blinkNone'; }
  else if (perMin > 50) { sB = 0.7; key = 'ex.blinkFast'; }
  let asym = NaN;
  if (blinks >= 2) {
    const mL = mean(L), mR = mean(Rr);
    let num = 0, dl = 0, dr = 0;
    for (let i = 0; i < L.length; i++) { num += (L[i] - mL) * (Rr[i] - mR); dl += (L[i] - mL) ** 2; dr += (Rr[i] - mR) ** 2; }
    asym = num / Math.sqrt(dl * dr + 1e-9);
    if (asym < 0.6) { sB = Math.max(sB, 0.72); key = 'ex.blinkAsym'; }
  }
  out.push(mk('face.blink', sB, wB, sB > 0.65 ? 'medium' : 'info', `${blinks} blinks / ${fmt(span, 1)}s (${fmt(perMin, 0)}/min)${Number.isFinite(asym) ? ` · L/R corr ${fmt(asym, 2)}` : ''} @${fmt(fps, 1)}fps`, key, true, 'face'));

  // lip-sync
  if (env) {
    const jaw = dets.map((d) => d.blend.jawOpen);
    const sj = std(jaw);
    const lag = (tau: number) => {
      const a = ts.map((t) => env(t + tau));
      const ma = mean(a), mj = mean(jaw);
      let num = 0, da = 0, dj = 0;
      for (let i = 0; i < a.length; i++) { num += (a[i] - ma) * (jaw[i] - mj); da += (a[i] - ma) ** 2; dj += (jaw[i] - mj) ** 2; }
      return { c: num / Math.sqrt(da * dj + 1e-12), sa: Math.sqrt(da / a.length) };
    };
    let best = { c: -1, tau: 0 }, sa = 0;
    for (let tau = -0.4; tau <= 0.4001; tau += 0.04) { const r = lag(tau); sa = r.sa; if (r.c > best.c) best = { c: r.c, tau }; }
    if (sj > 0.04 && sa > 0.005 && good.length >= 20) {
      let s = 0.3, key2 = 'ex.lipOk';
      if (best.c < 0.12) { s = 0.7; key2 = 'ex.lipNone'; }
      else if (Math.abs(best.tau) > 0.2 && best.c > 0.25) { s = 0.72; key2 = 'ex.lipLag'; }
      else if (best.c < 0.25) { s = 0.5; key2 = 'ex.lipWeak'; }
      out.push(mk('face.lipsync', s, 0.5 * ramp(good.length, 20, 60), s > 0.65 ? 'medium' : 'info', `peak r = ${fmt(best.c, 2)} @ lag ${Math.round(best.tau * 1000)} ms`, key2, true, 'face'));
    }
  }
  return out;
}

