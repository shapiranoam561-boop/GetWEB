import { fft2LogMag } from '../fft';
import { clamp, fmt, mean, median, ramp, std, percentile } from '../math';
import type { Signal } from '../types';
import type { MetaFinding } from './metadata';
import { canvasFrom, cropGray, gauss, heatToDataUrl, median3, sobelMag, type Gray } from './pixels';

const pow2floor = (n: number, cap = 512) => { let p = 64; while (p * 2 <= Math.min(n, cap)) p *= 2; return p; };

export interface ImageAnalysis {
  signals: Signal[];
  residualUrl?: string;
  elaUrl?: string;
  /** JPEG 8x8 grid detected in pixels */
  jpegGrid: boolean;
  raw: Record<string, number>;
}

/** Blockiness ratio: mean |Δ| across 8-px column/row boundaries vs. elsewhere. >1.06 ≈ JPEG grid. */
function blockiness(g: Gray): number {
  const { data, w, h } = g;
  let on = 0, off = 0, nOn = 0, nOff = 0;
  for (let y = 0; y < h; y++) for (let x = 1; x < w; x++) {
    const d = Math.abs(data[y * w + x] - data[y * w + x - 1]);
    if (x % 8 === 0) { on += d; nOn++; } else { off += d; nOff++; }
  }
  for (let y = 1; y < h; y++) for (let x = 0; x < w; x++) {
    const d = Math.abs(data[y * w + x] - data[(y - 1) * w + x]);
    if (y % 8 === 0) { on += d; nOn++; } else { off += d; nOff++; }
  }
  return nOn && nOff && off > 0 ? (on / nOn) / (off / nOff) : 1;
}

function spectral(g: Gray, lossy: boolean): { sigs: Signal[]; raw: Record<string, number> } {
  const n = pow2floor(Math.min(g.w, g.h));
  const sigs: Signal[] = [];
  const raw: Record<string, number> = {};
  if (Math.min(g.w, g.h) < 128) {
    return { sigs: [mk('spectral.peaks', 0.5, 0, 'info', 'n/a', 'ex.tooSmall', false)], raw };
  }
  const x0 = (g.w - n) >> 1, y0 = (g.h - n) >> 1;
  const c = cropGray(g, x0, y0, n, n);
  const L = fft2LogMag(c.data, n);
  // local mean over an 11x11 wrap-around window (separable)
  const R = 5, tmp = new Float32Array(n * n), loc = new Float32Array(n * n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    let s = 0;
    for (let k = -R; k <= R; k++) s += L[y * n + ((x + k + n) % n)];
    tmp[y * n + x] = s;
  }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    let s = 0;
    for (let k = -R; k <= R; k++) s += tmp[((y + k + n) % n) * n + x];
    loc[y * n + x] = s;
  }
  const step = n / 8;
  let maxFree = 0, maxGrid = 0, nyq = 0, freeCount = 0;
  let freeAt = { u: 0, v: 0 };
  for (let v = 0; v < n; v++) for (let u = 0; u < n; u++) {
    const su = u > n / 2 ? u - n : u, sv = v > n / 2 ? v - n : v;
    if (Math.abs(su) <= 4 && Math.abs(sv) <= 4) continue;
    if (sv < 0 || (sv === 0 && su < 0)) continue; // conjugate half
    // neighbourhood mean excluding the 3x3 core
    let core = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) core += L[((v + dy + n) % n) * n + ((u + dx + n) % n)];
    const nb = (loc[v * n + u] - core) / (121 - 9);
    const p = L[v * n + u] - nb;
    if (p < 0.4) continue;
    const onGrid = (a: number) => { const m = Math.abs(a) % step; return Math.min(m, step - m) <= 1.5; };
    const isGrid = onGrid(su) && onGrid(sv) && (su !== 0 || sv !== 0);
    const isNyq = Math.abs(su) >= n / 2 - 1 || Math.abs(sv) >= n / 2 - 1;
    if (isNyq) nyq = Math.max(nyq, p);
    if (isGrid) maxGrid = Math.max(maxGrid, p);
    else { if (p > 0.5) freeCount++; if (p > maxFree) { maxFree = p; freeAt = { u: su, v: sv }; } }
  }
  const gridEff = lossy ? 0 : maxGrid;
  const strength = Math.max(ramp(maxFree, 0.7, 1.5), ramp(gridEff, 0.5, 1.1), ramp(nyq, 0.6, 1.3));
  const s = 0.28 + 0.64 * strength;
  raw.peakFree = maxFree; raw.peakGrid = maxGrid; raw.peakNyq = nyq;
  sigs.push(mk('spectral.peaks', s, 0.6, strength > 0.55 ? 'high' : strength > 0.25 ? 'medium' : 'info',
    `peak ${fmt(Math.max(maxFree, gridEff, nyq), 2)} log₁₀ · free ${freeCount}${lossy ? ' · JPEG-grid ignored' : ''}${maxFree > 0.5 ? ` @(${freeAt.u},${freeAt.v})` : ''}`,
    strength > 0.25 ? 'ex.spectralPeaks' : 'ex.spectralClean', true));

  // radial roll-off: amplitude drop between mid band and high band
  const bandMean = (r0: number, r1: number) => {
    let s2 = 0, k = 0;
    for (let v = 0; v < n; v++) for (let u = 0; u < n; u++) {
      const su = u > n / 2 ? u - n : u, sv = v > n / 2 ? v - n : v;
      const r = Math.hypot(su, sv) / n;
      if (r >= r0 && r < r1) { s2 += L[v * n + u]; k++; }
    }
    return k ? s2 / k : 0;
  };
  const drop = bandMean(0.05, 0.1) - bandMean(0.32, 0.45);
  raw.rolloff = drop;
  const smooth = ramp(drop, 1.9, 2.8), over = ramp(drop, 0.7, 0.2);
  sigs.push(mk('spectral.rolloff', 0.42 + 0.46 * smooth + 0.25 * over, 0.2, smooth > 0.6 || over > 0.6 ? 'medium' : 'info',
    `Δ(mid→high) = ${fmt(drop, 2)} log₁₀`, smooth > 0.3 ? 'ex.rolloffSmooth' : over > 0.3 ? 'ex.rolloffSharp' : 'ex.rolloffNatural', true));
  return { sigs, raw };
}

function noise(g: Gray, lossy: boolean, qf: number): { sigs: Signal[]; raw: Record<string, number>; residual?: string } {
  const n = pow2floor(Math.min(g.w, g.h));
  const sigs: Signal[] = [], raw: Record<string, number> = {};
  if (Math.min(g.w, g.h) < 96) return { sigs: [mk('noise.level', 0.5, 0, 'info', 'n/a', 'ex.tooSmall', false)], raw };
  const x0 = (g.w - n) >> 1, y0 = (g.h - n) >> 1;
  const c = cropGray(g, x0, y0, n, n);
  const med = median3(c);
  const res = new Float32Array(n * n);
  for (let i = 0; i < res.length; i++) res[i] = c.data[i] - med[i];
  const sm = gauss(c.data, n, n, 1.2);
  const grad = sobelMag({ data: sm, w: n, h: n });
  // flat-region noise estimate (MAD)
  const flat: number[] = [];
  const lumBins: number[][] = [[], [], [], []];
  for (let i = 0; i < res.length; i++) {
    if (grad[i] < 2.5 && c.data[i] > 12 && c.data[i] < 243) {
      flat.push(res[i]);
      lumBins[Math.min(3, (c.data[i] / 64) | 0)].push(res[i]);
    }
  }
  const mad = (a: number[]) => { const m = median(a); return 1.4826 * median(a.map((v) => Math.abs(v - m))); };
  const sigma = flat.length > 500 ? mad(flat) : NaN;
  raw.noiseSigma = sigma; raw.flatCover = flat.length / res.length;
  // block-wise uniformity + flat 8x8 block share
  const B = 32; const bs: number[] = [];
  for (let by = 0; by + B <= n; by += B) for (let bx = 0; bx + B <= n; bx += B) {
    const v: number[] = [];
    for (let y = 0; y < B; y++) for (let x = 0; x < B; x++) { const i = (by + y) * n + bx + x; if (grad[i] < 3) v.push(res[i]); }
    if (v.length > 200) bs.push(mad(v));
  }
  const cv = bs.length > 5 ? std(bs) / (mean(bs) + 0.05) : NaN;
  let flatBlocks = 0, totalBlocks = 0;
  for (let by = 0; by + 8 <= n; by += 8) for (let bx = 0; bx + 8 <= n; bx += 8) {
    let s = 0, s2 = 0, mu = 0;
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { const v = c.data[(by + y) * n + bx + x]; s += v; s2 += v * v; }
    mu = s / 64; const sd = Math.sqrt(Math.max(0, s2 / 64 - mu * mu));
    totalBlocks++; if (sd < 0.75 && mu > 12 && mu < 243) flatBlocks++;
  }
  const flatFrac = flatBlocks / totalBlocks;
  raw.noiseCv = cv; raw.flatFrac = flatFrac;
  // luminance dependence (Poisson-Gaussian sensors: brighter -> noisier)
  const bsig = lumBins.map((a) => (a.length > 300 ? mad(a) : NaN));
  const valid = bsig.filter((v) => Number.isFinite(v));
  const dep = valid.length >= 2 ? valid[valid.length - 1] - valid[0] : NaN;
  raw.noiseDep = dep;

  if (Number.isFinite(sigma)) {
    const low = ramp(sigma, 0.4, 0.05);
    const w = (lossy ? 0.5 : 0.65) * qf; // social-media re-encodes (low JPEG quality / downscaling) erase sensor noise by design
    sigs.push(mk('noise.level', 0.25 + 0.67 * low, w, low > 0.7 ? 'high' : low > 0.4 ? 'medium' : 'info',
      `σ(noise) = ${fmt(sigma, 2)} levels · flat blocks ${fmt(flatFrac * 100, 0)}%`, low > 0.4 ? 'ex.noiseLow' : 'ex.noiseNatural', true));
  } else {
    sigs.push(mk('noise.level', 0.45, 0.2, 'info', `flat-region coverage ${fmt(flatFrac * 100, 0)}%`, 'ex.noiseNoFlat', true));
  }
  if (Number.isFinite(cv)) {
    const incon = ramp(cv, 1.3, 2.6);
    sigs.push(mk('noise.uniformity', 0.4 + 0.5 * incon, 0.15, incon > 0.6 ? 'medium' : 'info',
      `CV(block σ) = ${fmt(cv, 2)}${Number.isFinite(dep) ? ` · lum-dependence ${fmt(dep, 2)}` : ''}`, incon > 0.3 ? 'ex.noiseInconsistent' : 'ex.noiseConsistent', true));
  }
  // natural grain: sensor shot-noise grows with brightness (Poisson-Gaussian); only ever argues FOR authenticity
  if (Number.isFinite(dep) && Number.isFinite(sigma) && sigma >= 0.45 && dep >= 0.2) {
    sigs.push(mk('noise.grain', 0.27, 0.25, 'info', `σ rises ${fmt(dep, 2)} levels from shadows to highlights`, 'ex.grainNatural', true));
  }
  // flat-with-crisp-edges ("plastic")
  const edgeFrac = percentile(Array.from(grad), 0.97);
  const plastic = ramp(flatFrac, 0.25, 0.75) * ramp(edgeFrac, 6, 18);
  raw.plastic = plastic;
  sigs.push(mk('texture.plastic', 0.33 + 0.57 * plastic, 0.35, plastic > 0.6 ? 'medium' : 'info',
    `flat 8×8 blocks ${fmt(flatFrac * 100, 0)}% · p97 edge ${fmt(edgeFrac, 1)}`, plastic > 0.3 ? 'ex.plastic' : 'ex.textureNatural', true));

  // residual visualisation (central 256 area)
  const vs = Math.min(n, 256), vx = (n - vs) >> 1;
  const vis = new Float32Array(vs * vs);
  for (let y = 0; y < vs; y++) for (let x = 0; x < vs; x++) vis[y * vs + x] = Math.abs(res[(y + vx) * n + x + vx]);
  return { sigs, raw, residual: heatToDataUrl(vis, vs, vs, 0, 8) };
}

async function ela(src: CanvasImageSource, sw: number, sh: number, g: Gray): Promise<{ sig: Signal; url?: string }> {
  const n = pow2floor(Math.min(sw, sh), 512);
  if (Math.min(sw, sh) < 128) return { sig: mk('compression.ela', 0.5, 0, 'info', 'n/a', 'ex.tooSmall', false) };
  const x0 = (sw - n) >> 1, y0 = (sh - n) >> 1;
  const [c0, ctx0] = canvasFrom(n, n);
  ctx0.drawImage(src, x0, y0, n, n, 0, 0, n, n);
  const blob: Blob | null = await new Promise((r) => c0.toBlob(r, 'image/jpeg', 0.75));
  if (!blob) return { sig: mk('compression.ela', 0.5, 0, 'info', 'n/a', 'ex.tooSmall', false) };
  const bmp = await createImageBitmap(blob);
  const [, ctx1] = canvasFrom(n, n);
  ctx1.drawImage(bmp, 0, 0);
  const a = ctx0.getImageData(0, 0, n, n).data, b = ctx1.getImageData(0, 0, n, n).data;
  const e = new Float32Array(n * n);
  for (let i = 0; i < n * n; i++) e[i] = (Math.abs(a[i * 4] - b[i * 4]) + Math.abs(a[i * 4 + 1] - b[i * 4 + 1]) + Math.abs(a[i * 4 + 2] - b[i * 4 + 2])) / 3;
  const c = cropGray(g, x0, y0, n, n);
  const grad = sobelMag(c);
  const B = 16; const ratios: number[] = []; const tex: number[] = []; const bl: number[] = [];
  for (let by = 0; by + B <= n; by += B) for (let bx = 0; bx + B <= n; bx += B) {
    let se = 0, sg = 0;
    for (let y = 0; y < B; y++) for (let x = 0; x < B; x++) { const i = (by + y) * n + bx + x; se += e[i]; sg += grad[i]; }
    se /= B * B; sg /= B * B;
    bl.push(se); tex.push(sg);
    if (sg > 3) ratios.push(se / (sg + 1));
  }
  const med = median(ratios);
  let out = 0;
  for (const r of ratios) if (r < med * 0.35 || r > med * 2.6) out++;
  const frac = ratios.length ? out / ratios.length : 0;
  const url = heatToDataUrl(e, n, n, 0, Math.max(4, percentile(Array.from(e), 0.995)));
  const s = ramp(frac, 0.05, 0.22);
  return { url, sig: mk('compression.ela', 0.35 + 0.55 * s, 0.3, s > 0.6 ? 'medium' : 'info', `outlier blocks ${fmt(frac * 100, 1)}% · mean ELA ${fmt(mean(e), 2)}`, s > 0.3 ? 'ex.elaOutliers' : 'ex.elaUniform', true) };
}

export function provenanceSignal(m: MetaFinding, kind: 'image' | 'video' | 'audio'): Signal {
  const pillar = kind === 'audio' ? 'audio' : 'visual';
  if (m.c2paAiAssertion || m.generationParams || m.generatorTags.length) {
    const what = m.c2paAiAssertion ? 'C2PA/IPTC "trainedAlgorithmicMedia"' : m.generationParams ? 'prompt/sampler parameters' : m.generatorTags.join(', ');
    return { ...mk('meta.provenance', 0.98, 1, 'high', what, 'ex.metaAi', true, pillar), definitive: 'ai' };
  }
  if (m.aiEdited) return mk('meta.provenance', 0.72, 0.45, 'medium', `AI editing reported: ${m.aiEditTags.join(', ')}`, 'ex.metaAiEdit', true, pillar);
  if (m.cameraProof >= 0.6) return { ...mk('meta.provenance', 0.04, 1, 'low', m.cameraSummary, 'ex.metaCameraStrong', true, pillar), definitive: 'real' };
  if (m.cameraProof >= 0.35) return mk('meta.provenance', 0.12, 0.7, 'low', m.cameraSummary, 'ex.metaCamera', true, pillar);
  if (m.c2pa) return mk('meta.provenance', 0.3, 0.45, 'info', 'C2PA manifest present (no AI assertion)', 'ex.metaC2pa', true, pillar);
  if (m.exifInconsistent) return mk('meta.provenance', 0.6, 0.3, 'low', `${m.cameraMake} / ${m.cameraModel} — inconsistent`, 'ex.metaInconsistent', true, pillar);
  if (kind === 'image') return mk('meta.provenance', 0.5, 0.1, 'info', m.hasExif ? 'EXIF without camera hardware fields' : 'no EXIF / provenance (typical of social-media re-encodes)', 'ex.metaNone', true, pillar);
  return mk('meta.provenance', 0.5, 0, 'info', 'no provenance tags', 'ex.metaNone', false, pillar);
}

export async function analyzeImagePixels(
  src: CanvasImageSource, sw: number, sh: number, imgData: ImageData, g: Gray, lossyHint: boolean, jpegQuality?: number,
): Promise<ImageAnalysis> {
  void imgData;
  const sample = cropGray(g, (g.w - Math.min(g.w, 512)) >> 1, (g.h - Math.min(g.h, 512)) >> 1, Math.min(g.w, 512), Math.min(g.h, 512));
  const bk = blockiness(sample);
  const jpegGrid = bk > 1.06;
  const lossy = lossyHint || jpegGrid;
  const sp = spectral(g, lossy);
  const qf = jpegQuality === undefined ? (lossyHint ? 0.7 : 1) : jpegQuality < 80 ? 0.2 : jpegQuality < 90 ? 0.5 : 1;
  const nz = noise(g, lossy, qf);
  let el: { sig: Signal; url?: string };
  try { el = await ela(src, sw, sh, g); } catch { el = { sig: mk('compression.ela', 0.5, 0, 'info', 'n/a', 'ex.tooSmall', false) }; }
  const sigs = [...sp.sigs, ...nz.sigs, el.sig];
  for (const s of sigs) s.pillar = 'visual';
  return { signals: sigs, residualUrl: nz.residual, elaUrl: el.url, jpegGrid, raw: { ...sp.raw, ...nz.raw, blockiness: bk } };
}

/** Signal factory (pillar is set by the caller). */
export function mk(id: string, aiScore: number, weight: number, severity: Signal['severity'], measurement: string, explainKey: string, assessed: boolean, pillar: Signal['pillar'] = 'visual', region?: Signal['region']): Signal {
  return { id, pillar, titleKey: `sig.${id}`, aiScore: clamp(aiScore, 0.02, 0.98), weight: assessed ? weight : 0, severity, measurement, explainKey, assessed, region };
}
