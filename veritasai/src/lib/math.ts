export const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
export const mean = (a: ArrayLike<number>) => {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i];
  return a.length ? s / a.length : 0;
};
export const std = (a: ArrayLike<number>) => {
  if (a.length < 2) return 0;
  const m = mean(a);
  let s = 0;
  for (let i = 0; i < a.length; i++) s += (a[i] - m) ** 2;
  return Math.sqrt(s / (a.length - 1));
};
export const median = (a: ArrayLike<number>) => {
  if (!a.length) return 0;
  const b = Array.from(a).sort((x, y) => x - y);
  const m = b.length >> 1;
  return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2;
};
export const percentile = (a: ArrayLike<number>, p: number) => {
  if (!a.length) return 0;
  const b = Array.from(a).sort((x, y) => x - y);
  return b[Math.min(b.length - 1, Math.max(0, Math.floor(p * (b.length - 1))))];
};
/** smooth monotone map: value → 0..1 with 0.5 at `mid`, slope controls steepness (sign gives direction) */
export const logistic = (v: number, mid: number, slope: number) => 1 / (1 + Math.exp(-slope * (v - mid)));
/** linear ramp 0 at `a`, 1 at `b` (works for a>b too) */
export const ramp = (v: number, a: number, b: number) => clamp((v - a) / (b - a));
export const fmt = (v: number, d = 2) => (Number.isFinite(v) ? v.toFixed(d) : '—');
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** One-decimal percentages that always sum to exactly 100.0. */
export function splitPercent(ai01: number): { ai: number; real: number } {
  const tenths = Math.round(clamp(ai01) * 1000);
  return { ai: tenths / 10, real: (1000 - tenths) / 10 };
}
