import { get, set } from 'idb-keyval';
import { createWorker, type Worker } from 'tesseract.js';
import type { Signal } from '../types';
import { canvasFrom } from './pixels';
import { mk } from './image';

/** On-device OCR of the frame margins (bottom / top strips) to find camera stamps and AI-generator badges. */
let workerP: Promise<Worker | null> | null = null;

async function getWorker(): Promise<Worker | null> {
  if (!workerP) {
    workerP = (async () => {
      try {
        const u = (p: string) => new URL(p, document.baseURI).href;
        // The static host serves language data as *.data.txt, so seed tesseract's own IndexedDB cache with the (gzipped) bytes.
        for (const lang of ['eng', 'heb']) {
          const key = `./${lang}.traineddata`;
          if ((await get(key)) === undefined) await set(key, new Uint8Array(await (await fetch(u(`ocr/${lang}.data.txt`))).arrayBuffer()));
        }
        const w = await createWorker(['eng', 'heb'], 1, {
          workerPath: u('ocr/worker.min.js'), corePath: u('ocr/tesseract-core-simd-lstm.wasm.js'), workerBlobURL: false, langPath: u('ocr'),
        } as never);
        await w.setParameters({ tessedit_pageseg_mode: '11' as never, user_defined_dpi: '150' });
        return w;
      } catch (e) {
        console.warn('[VeritasAI] OCR unavailable', e);
        return null;
      }
    })();
  }
  return workerP;
}

/** Crop a margin strip, upscale small text, stretch contrast; optionally invert. */
function prepStrip(src: HTMLCanvasElement, y0: number, y1: number, invert: boolean): HTMLCanvasElement {
  const sh = Math.max(8, Math.round((y1 - y0) * src.height));
  const sy = Math.round(y0 * src.height);
  const scale = Math.max(1, Math.min(3, 1600 / src.width));
  const [c, x] = canvasFrom(Math.min(2400, Math.round(src.width * scale)), Math.round(sh * scale));
  x.imageSmoothingQuality = 'high';
  x.drawImage(src, 0, sy, src.width, sh, 0, 0, c.width, c.height);
  const id = x.getImageData(0, 0, c.width, c.height), d = id.data;
  const hist = new Uint32Array(256);
  for (let i = 0; i < d.length; i += 4) hist[Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2])]++;
  const total = d.length / 4;
  let acc = 0, lo = 0, hi = 255;
  for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc > total * 0.02) { lo = v; break; } }
  acc = 0;
  for (let v = 255; v >= 0; v--) { acc += hist[v]; if (acc > total * 0.02) { hi = v; break; } }
  const span = Math.max(24, hi - lo);
  for (let i = 0; i < d.length; i += 4) {
    let g = ((0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2] - lo) / span) * 255;
    g = Math.max(0, Math.min(255, g));
    if (invert) g = 255 - g;
    d[i] = d[i + 1] = d[i + 2] = g;
  }
  x.putImageData(id, 0, 0);
  return c;
}

type W = { text: string; confidence: number };
/** tesseract.js v7 nests words under blocks → paragraphs → lines; fall back to plain text. */
function wordsOf(data: unknown): W[] {
  const d = data as { words?: W[]; blocks?: { paragraphs?: { lines?: { words?: W[] }[] }[] }[]; text?: string };
  if (d.words?.length) return d.words;
  const out: W[] = [];
  for (const b of d.blocks ?? []) for (const p of b.paragraphs ?? []) for (const l of p.lines ?? []) out.push(...(l.words ?? []));
  if (!out.length && d.text) out.push(...d.text.split(/\s+/).filter(Boolean).map((t) => ({ text: t, confidence: 70 })));
  return out;
}

const CAMERA_BRAND = '(?:iphone|apple|xiaomi|redmi|poco|samsung|galaxy|huawei|honor|oppo|vivo|realme|oneplus|pixel|google|leica|canon|nikon|sony|motorola|nothing)';
const RX = {
  shotOn: new RegExp(`shot\\s*(?:on|with)\\s*(?:an?\\s*)?${CAMERA_BRAND}`, 'i'),
  onBrand: /\bon\s+(?:an?\s+)?(?:iphone\s?\d*|galaxy\s?\w*|xiaomi|redmi|pixel\s?\d*|huawei|oppo|vivo|oneplus|honor)/i,
  shotOnHe: /צולם\s*(?:ב|עם|על)/,
  stamp: /\b(?:19|20)\d{2}\s*[-/.:]\s*\d{1,2}\s*[-/.:]\s*\d{1,2}\b.{0,12}\d{1,2}\s*:\s*\d{2}/,
  aiPhrase: /(?:made|created|generated|imagined|produced|edited)\s*(?:with|by|using)\s*(?:ai|al|artificial|gemini|midjourney|dall|grok|sora|runway|kling|veo|firefly|flux|imagen|chatgpt|openai|meta ai)|(?:ai|al)[\s-]*(?:generated|created|made)|(?:generated|created)\s*(?:by|with)\s*(?:ai|al)\b|\bgenerated\s*content\b/i,
  aiPhraseHe: /הוכן\s*באמצעות|נוצר\s*(?:ב|על\s*ידי|באמצעות)\s*(?:אמצעות\s*)?(?:בינה|ai)|בינה\s*מלאכותית|נוצר\s*ב-?ai/i,
  aiBrand: /\b(?:midjourney|dall[\s·.-]?e|grok|sora|runway(?:ml)?|kling|veo\s?[23]?|adobe\s*firefly|imagen|gemini|synthid|meta\s*ai|hailuo|pika)\b/i,
};

export interface OcrHit { kind: 'camera' | 'ai-phrase' | 'ai-brand' | 'stamp'; text: string }
export interface OcrResult { available: boolean; hits: OcrHit[]; text: string }

export async function scanMargins(canvases: HTMLCanvasElement[]): Promise<OcrResult> {
  const w = await getWorker();
  if (!w) return { available: false, hits: [], text: '' };
  const hits: OcrHit[] = [];
  let all = '';
  for (const cv of canvases) {
    for (const [y0, y1] of [[0.82, 1], [0, 0.14]] as const) {
      for (const inv of [false, true]) {
        try {
          const r = await w.recognize(prepStrip(cv, y0, y1, inv));
          const words = wordsOf(r.data).filter((x) => x.confidence >= 55 && x.text.trim().length >= 2);
          const text = words.map((x) => x.text).join(' ');
          all += ' ' + text;
          const hi = words.filter((x) => x.confidence >= 80).map((x) => x.text).join(' ');
          const push = (kind: OcrHit['kind'], m: RegExpMatchArray | null) => { if (m && !hits.some((h) => h.kind === kind && h.text.toLowerCase() === m[0].toLowerCase())) hits.push({ kind, text: m[0] }); };
          push('ai-phrase', text.match(RX.aiPhrase)); push('ai-phrase', text.match(RX.aiPhraseHe));
          push('ai-brand', hi.match(RX.aiBrand));
          push('camera', text.match(RX.shotOn)); push('camera', text.match(RX.onBrand)); push('camera', text.match(RX.shotOnHe));
          push('stamp', text.match(RX.stamp));
        } catch { /* a failed strip must never break the scan */ }
      }
    }
  }
  return { available: true, hits, text: all.trim() };
}

export function ocrSignals(o: OcrResult): Signal[] {
  if (!o.available) return [];
  const ai = o.hits.find((h) => h.kind === 'ai-phrase');
  const brand = o.hits.find((h) => h.kind === 'ai-brand');
  const cam = o.hits.find((h) => h.kind === 'camera');
  const stamp = o.hits.find((h) => h.kind === 'stamp');
  if (ai) return [{ ...mk('watermark.ai', 0.98, 1, 'high', `"${ai.text}"`, 'ex.wmAi', true), definitive: 'ai' }];
  if (cam) return [mk('watermark.camera', 0.06, 0.9, 'low', `"${cam.text}"`, 'ex.wmCamera', true)];
  if (brand) return [mk('watermark.aibrand', 0.82, 0.55, 'medium', `"${brand.text}" in image margin`, 'ex.wmBrand', true)];
  if (stamp) return [mk('watermark.camera', 0.2, 0.4, 'low', `date/time stamp "${stamp.text}"`, 'ex.wmStamp', true)];
  return [mk('watermark.none', 0.4, 0.2, 'info', 'no camera or AI badge text in the margins', 'ex.wmNone', true)];
}

/** Test hook: raw OCR output for one margin strip. */
export async function debugStrip(cv: HTMLCanvasElement, y0: number, y1: number, inv: boolean) {
  const w = await getWorker();
  const strip = prepStrip(cv, y0, y1, inv);
  const r = w ? await w.recognize(strip) : null;
  return { url: strip.toDataURL('image/png'), text: r?.data.text, words: (r ? wordsOf(r.data) : []).map((x) => `${x.text}:${Math.round(x.confidence)}`) };
}
