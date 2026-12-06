import { clamp } from '../math';

export interface Gray { data: Float32Array; w: number; h: number }

export function toGray(img: ImageData): Gray {
  const { data, width: w, height: h } = img;
  const g = new Float32Array(w * h);
  for (let i = 0, j = 0; i < g.length; i++, j += 4) g[i] = 0.299 * data[j] + 0.587 * data[j + 1] + 0.114 * data[j + 2];
  return { data: g, w, h };
}

export function cropGray(g: Gray, x0: number, y0: number, w: number, h: number): Gray {
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) out[y * w + x] = g.data[(y0 + y) * g.w + x0 + x];
  return { data: out, w, h };
}

export function median3(g: Gray): Float32Array {
  const { data, w, h } = g;
  const out = new Float32Array(w * h);
  const v = new Float32Array(9);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let k = 0;
      for (let dy = -1; dy <= 1; dy++) {
        const yy = clamp(y + dy, 0, h - 1) | 0;
        for (let dx = -1; dx <= 1; dx++) v[k++] = data[yy * w + (clamp(x + dx, 0, w - 1) | 0)];
      }
      // partial insertion sort for the median
      for (let i = 1; i < 9; i++) { const t = v[i]; let j = i - 1; while (j >= 0 && v[j] > t) { v[j + 1] = v[j]; j--; } v[j + 1] = t; }
      out[y * w + x] = v[4];
    }
  }
  return out;
}

export function boxBlur(src: Float32Array, w: number, h: number, r: number): Float32Array {
  const tmp = new Float32Array(w * h), out = new Float32Array(w * h);
  const win = 2 * r + 1;
  for (let y = 0; y < h; y++) {
    let s = 0;
    for (let x = -r; x <= r; x++) s += src[y * w + clamp(x, 0, w - 1)];
    for (let x = 0; x < w; x++) {
      tmp[y * w + x] = s / win;
      s += src[y * w + Math.min(w - 1, x + r + 1)] - src[y * w + Math.max(0, x - r)];
    }
  }
  for (let x = 0; x < w; x++) {
    let s = 0;
    for (let y = -r; y <= r; y++) s += tmp[clamp(y, 0, h - 1) * w + x];
    for (let y = 0; y < h; y++) {
      out[y * w + x] = s / win;
      s += tmp[Math.min(h - 1, y + r + 1) * w + x] - tmp[Math.max(0, y - r) * w + x];
    }
  }
  return out;
}

/** Gaussian approximated by three box blurs. */
export function gauss(src: Float32Array, w: number, h: number, sigma: number): Float32Array {
  const r = Math.max(1, Math.round(Math.sqrt((12 * sigma * sigma) / 3 + 1) / 2));
  let o = boxBlur(src, w, h, r);
  o = boxBlur(o, w, h, r);
  return boxBlur(o, w, h, r);
}

export function sobelMag(g: Gray): Float32Array {
  const { data, w, h } = g;
  const out = new Float32Array(w * h);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const gx = data[i - w + 1] + 2 * data[i + 1] + data[i + w + 1] - data[i - w - 1] - 2 * data[i - 1] - data[i + w - 1];
      const gy = data[i + w - 1] + 2 * data[i + w] + data[i + w + 1] - data[i - w - 1] - 2 * data[i - w] - data[i - w + 1];
      out[i] = Math.hypot(gx, gy) / 8;
    }
  }
  return out;
}

export interface Ycc { y: number; cb: number; cr: number }
export function rgbToYcc(r: number, g: number, b: number): Ycc {
  return {
    y: 0.299 * r + 0.587 * g + 0.114 * b,
    cb: 128 - 0.168736 * r - 0.331264 * g + 0.5 * b,
    cr: 128 + 0.5 * r - 0.418688 * g - 0.081312 * b,
  };
}
export const isSkin = (r: number, g: number, b: number) => {
  const c = rgbToYcc(r, g, b);
  return c.y > 40 && c.cb > 77 && c.cb < 127 && c.cr > 133 && c.cr < 177;
};

/** Mean + std of a fine-detail residual (value - gaussian(1.2)) inside a rectangle. */
export function detailSigma(g: Gray, x0: number, y0: number, w: number, h: number): number {
  x0 = Math.max(1, Math.floor(x0)); y0 = Math.max(1, Math.floor(y0));
  w = Math.min(Math.floor(w), g.w - 1 - x0); h = Math.min(Math.floor(h), g.h - 1 - y0);
  if (w < 6 || h < 6) return NaN;
  const sub = cropGray(g, x0, y0, w, h);
  const bl = gauss(sub.data, w, h, 1.0);
  let s = 0, s2 = 0, n = 0;
  for (let i = 0; i < sub.data.length; i++) { const r = sub.data[i] - bl[i]; s += r; s2 += r * r; n++; }
  const m = s / n;
  return Math.sqrt(Math.max(0, s2 / n - m * m));
}

export function canvasFrom(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('2D canvas unavailable');
  return [c, ctx];
}

/** Draw a float map as a heat visualisation (blue→amber→red). */
export function heatToDataUrl(map: Float32Array, w: number, h: number, lo: number, hi: number): string {
  const [c, ctx] = canvasFrom(w, h);
  const img = ctx.createImageData(w, h);
  for (let i = 0; i < map.length; i++) {
    const t = clamp((map[i] - lo) / (hi - lo));
    const r = Math.round(255 * clamp(t * 2));
    const g = Math.round(255 * clamp(t < 0.5 ? t * 1.2 : (1 - t) * 1.6));
    const b = Math.round(255 * clamp(1 - t * 1.6));
    img.data[i * 4] = r; img.data[i * 4 + 1] = g; img.data[i * 4 + 2] = b; img.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return c.toDataURL('image/png');
}
