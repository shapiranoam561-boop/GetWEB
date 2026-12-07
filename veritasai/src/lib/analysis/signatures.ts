import { fft } from '../fft';
import { fmt, ramp } from '../math';
import type { Signal } from '../types';
import { cropGray, median3, type Gray } from './pixels';
import { mk } from './image';

/**
 * Generator up-sampling fingerprint (Corvi et al. 2023; Durall et al. 2020).
 * Latent-diffusion VAE decoders and transposed-convolution GANs synthesise pixels on a fixed lattice, which leaves narrow
 * peaks in the power spectrum of the *noise residual* at multiples of 1/2, 1/4 and 1/8 cycles/pixel. Camera images have
 * no such lattice. Score = mean over the three periods of the 4 strongest grid peaks above their local 7×7 median (log10 power).
 * Calibrated on tools/eval/corpus: native SD-v1 PNGs 0.97–1.36 (5/7), all 24 real images ≤ 0.74.
 */
export function latentGrid(g: Gray, jpeg: boolean): { sig: Signal; score: number } {
  const side = Math.min(g.w, g.h);
  if (side < 192) return { sig: mk('gen.grid', 0.5, 0, 'info', 'image too small', 'ex.tooSmall', false), score: 0 };
  let n = 128; while (n * 2 <= Math.min(side, 512)) n *= 2;
  const c = cropGray(g, (g.w - n) >> 1, (g.h - n) >> 1, n, n);
  const med = median3(c);
  const re = new Float64Array(n * n), im = new Float64Array(n * n);
  let m = 0;
  for (let i = 0; i < n * n; i++) { re[i] = c.data[i] - med[i]; m += re[i]; }
  m /= n * n;
  for (let i = 0; i < n * n; i++) re[i] -= m;
  const rr = new Float64Array(n), ri = new Float64Array(n);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) { rr[x] = re[y * n + x]; ri[x] = 0; }
    fft(rr, ri);
    for (let x = 0; x < n; x++) { re[y * n + x] = rr[x]; im[y * n + x] = ri[x]; }
  }
  for (let x = 0; x < n; x++) {
    for (let y = 0; y < n; y++) { rr[y] = re[y * n + x]; ri[y] = im[y * n + x]; }
    fft(rr, ri);
    for (let y = 0; y < n; y++) { re[y * n + x] = rr[y]; im[y * n + x] = ri[y]; }
  }
  const L = (v: number, u: number) => { const i = (((v % n) + n) % n) * n + (((u % n) + n) % n); return Math.log10(re[i] * re[i] + im[i] * im[i] + 1e-9); };
  const buf = new Float64Array(49);
  const localMed = (v: number, u: number) => {
    let k = 0;
    for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) buf[k++] = L(v + dy, u + dx);
    return buf.slice(0, k).sort()[k >> 1];
  };
  const perScore: number[] = [];
  for (const per of [2, 4, 8]) {
    const step = n / per, vals: number[] = [];
    for (let ky = -per / 2; ky < per / 2; ky++) for (let kx = -per / 2; kx < per / 2; kx++) {
      if (!ky && !kx) continue;
      vals.push(L(ky * step, kx * step) - localMed(ky * step, kx * step));
    }
    vals.sort((a, b) => b - a);
    perScore.push(vals.slice(0, 4).reduce((a, b) => a + b, 0) / Math.min(4, vals.length));
  }
  const score = (perScore[0] + perScore[1] + perScore[2]) / 3;
  // JPEG's own 8×8 quantisation adds lattice energy: demand more before calling it a generator lattice
  const lo = jpeg ? 0.88 : 0.85, hi = jpeg ? 1.15 : 1.1;
  const s = ramp(score, lo, hi);
  const sig = mk('gen.grid', 0.3 + 0.66 * s, s > 0 ? 0.95 : 0.35, s > 0.6 ? 'high' : s > 0.2 ? 'medium' : 'info',
    `lattice peaks ${fmt(score, 2)} (½ ${fmt(perScore[0], 2)} · ¼ ${fmt(perScore[1], 2)} · ⅛ ${fmt(perScore[2], 2)})`, s > 0.2 ? 'ex.gridFound' : 'ex.gridNone', true);
  return { sig, score };
}
