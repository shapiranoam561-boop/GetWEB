import { analyzeAudio, decodeAudio, wavRate, type AudioAnalysis } from './analysis/audio';
import { detectFace, faceStillSignals, ovalOf } from './analysis/face';
import { analyzeImagePixels, provenanceSignal } from './analysis/image';
import { ocrSignals, scanBody, scanMargins, textSignal, type OcrResult } from './analysis/ocr';
import { latentGrid } from './analysis/signatures';
import { handSignals } from './analysis/hands';
import { inspectMetadata, type MetaFinding } from './analysis/metadata';
import { canvasFrom, toGray } from './analysis/pixels';
import { analyzeVideo, type VideoAnalysis } from './analysis/video';
import { fuse } from './fuse';
import { runProviders } from './providers';
import type { AnalysisResult, FrameSample, Limit, MediaInfo, MediaKind, ProgressFn, Sensitivity, Signal } from './types';

export const ACCEPT = 'image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime,.mov,.mp4,.webm,.jpg,.jpeg,.png,.webp,audio/wav,audio/mpeg,audio/ogg,audio/webm,.wav,.mp3,.ogg,.m4a';

/** Hard input limits (checked before anything is decoded). */
export const MAX_BYTES = 400 * 1024 * 1024;
/** Below these the measurable evidence is too thin for any verdict — the result is "Inconclusive" with the reason. */
export const QUALITY = { minSide: 200, minVideoSec: 1.5, minAudioSec: 2, minFrames: 6 };

/** A user-facing input problem (the file is never analysed). `code` selects the human-readable message. */
export class InputError extends Error {
  constructor(public code: 'unsupported' | 'empty' | 'too-large', public detail = '') { super(code); this.name = 'InputError'; }
}

/** Validate a picked/dropped file before it is staged. Returns the media kind or throws InputError. */
export function validateFile(file: File): MediaKind {
  const kind = kindOf(file);
  if (!kind) throw new InputError('unsupported', file.name);
  if (file.size === 0) throw new InputError('empty', file.name);
  if (file.size > MAX_BYTES) throw new InputError('too-large', `${Math.round(file.size / 1048576)} MB`);
  return kind;
}

export function kindOf(file: File): MediaKind | null {
  const m = file.type.toLowerCase(), n = file.name.toLowerCase();
  if (m.startsWith('image/') || /\.(jpe?g|png|webp)$/.test(n)) return 'image';
  if (m.startsWith('video/') || /\.(mp4|webm|mov|m4v)$/.test(n)) return 'video';
  if (m.startsWith('audio/') || /\.(wav|mp3|ogg|m4a|opus|flac)$/.test(n)) return 'audio';
  return null;
}

let counter = 0;
const newId = () => `scan-${Date.now().toString(36)}-${(counter++).toString(36)}`;

async function imageToCanvas(file: File, maxDim: number): Promise<{ canvas: HTMLCanvasElement; nw: number; nh: number }> {
  const bmp = await createImageBitmap(file);
  const nw = bmp.width, nh = bmp.height;
  const s = Math.min(1, maxDim / Math.max(nw, nh));
  const [c, ctx] = canvasFrom(Math.max(1, Math.round(nw * s)), Math.max(1, Math.round(nh * s)));
  ctx.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  return { canvas: c, nw, nh };
}

async function nativeCrop(file: File, max: number): Promise<HTMLCanvasElement> {
  const bmp = await createImageBitmap(file);
  const w = Math.min(bmp.width, max), h = Math.min(bmp.height, max);
  const [c, ctx] = canvasFrom(w, h);
  ctx.drawImage(bmp, (bmp.width - w) >> 1, (bmp.height - h) >> 1, w, h, 0, 0, w, h);
  bmp.close();
  return c;
}

function thumb(c: HTMLCanvasElement, w = 160): string {
  const [t, x] = canvasFrom(w, Math.max(1, Math.round((c.height / c.width) * w)));
  x.drawImage(c, 0, 0, t.width, t.height);
  return t.toDataURL('image/jpeg', 0.72);
}

export interface RunOpts {
  progress?: ProgressFn;
  signal?: AbortSignal;
  sampleOf?: AnalysisResult['sampleOf'];
  sensitivity?: Sensitivity;
}

/** Re-apply the decision rules (e.g. after the sensitivity switch) without re-running any forensics. */
export function refuse(r: AnalysisResult, sensitivity: Sensitivity): AnalysisResult {
  const inputLimits = r.limits.filter((l) => l.code !== 'weak-evidence' && l.code !== 'no-checks');
  const f = fuse(r.signals, r.providers, r.info.kind, sensitivity, inputLimits);
  const notes = [...f.notes, ...r.notes.filter((n) => n === 'note.noFace' || n === 'note.providerFailed' || n === 'note.edited' || n === 'note.ocrOff')];
  return { ...r, sensitivity, verdict: f.verdict, aiPercent: f.aiPercent, realPercent: f.realPercent, confidence: f.confidence, confidenceLevel: f.confidenceLevel, lean: f.lean, mode: f.mode, pillars: f.pillars, rule: f.rule, strongFamilies: f.strongFamilies, notes, limits: [...inputLimits, ...f.addedLimits] };
}

export async function analyzeFile(file: File, opts: RunOpts = {}): Promise<AnalysisResult> {
  const t0 = performance.now();
  const progress: ProgressFn = opts.progress ?? (() => {});
  const kind = validateFile(file);
  const limits: Limit[] = [];

  const info: MediaInfo = { name: file.name, size: file.size, mime: file.type || 'application/octet-stream', kind };
  const previewUrl = URL.createObjectURL(file);
  const notes: string[] = [];
  const signals: Signal[] = [];

  progress('stage.metadata', 2);
  const headBuf = await file.slice(0, kind === 'image' ? file.size : 12 * 1024 * 1024).arrayBuffer();
  const meta: MetaFinding = inspectMetadata(headBuf, info.mime, file.name);
  signals.push(provenanceSignal(meta, kind));
  if (meta.aiEdited) limits.push({ code: 'ai-edited', blocking: true, detail: meta.aiEditTags.join(', ') });
  else if (meta.editedBy.length) limits.push({ code: 'edited', blocking: false, detail: meta.editedBy.join(', ') });

  const providersP = runProviders(file, info, opts.signal);
  let frames: FrameSample[] = [];
  let series: AnalysisResult['series'];
  let spectrogram: string | undefined, residualUrl: string | undefined, elaUrl: string | undefined;
  let ocr: OcrResult | null = null;

  try {
    if (kind === 'image') {
      progress('stage.decode', 8);
      const face = await imageToCanvas(file, 1600);
      info.width = face.nw; info.height = face.nh;
      if (Math.min(face.nw, face.nh) < QUALITY.minSide) limits.push({ code: 'low-res', blocking: true, detail: `${face.nw}×${face.nh}` });
      const px = face.nw > 1600 || face.nh > 1600 ? await nativeCrop(file, 1024) : face.canvas;
      const pxCtx = px.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
      const pxData = pxCtx.getImageData(0, 0, px.width, px.height);
      progress('stage.pixels', 20);
      const lossy = /jpe?g|webp/i.test(info.mime) || /\.(jpe?g|webp)$/i.test(file.name);
      const pxGray = toGray(pxData);
      const ia = await analyzeImagePixels(px, px.width, px.height, pxData, pxGray, lossy, meta.jpegQuality);
      signals.push(...ia.signals);
      signals.push(latentGrid(pxGray, lossy || ia.jpegGrid).sig);
      residualUrl = ia.residualUrl;
      progress('stage.face', 60);
      const fctx = face.canvas.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
      const det = await detectFace(face.canvas);
      const f: FrameSample = { index: 0, time: 0, url: thumb(face.canvas) };
      if (det) {
        const rgb = fctx.getImageData(0, 0, face.canvas.width, face.canvas.height);
        signals.push(...faceStillSignals(det, toGray(rgb), rgb));
        f.oval = ovalOf(det);
      } else notes.push('note.noFace');
      frames = [f];
      elaUrl = ia.elaUrl;
      progress('stage.anatomy', 70);
      signals.push(...(await handSignals(face.canvas)));
      progress('stage.ocr', 78);
      ocr = await scanMargins([face.canvas]);
      const txt = textSignal(await scanBody(face.canvas));
      if (txt) signals.push(txt);
    } else {
      // ---- audio track (video or audio file)
      let audio: AudioAnalysis | null = null;
      if (file.size <= 150 * 1024 * 1024) {
        progress('stage.audio', 6);
        const full = await file.arrayBuffer();
        const ab = await decodeAudio(full);
        if (ab && ab.duration > 0.3) {
          audio = analyzeAudio(ab, wavRate(full));
          signals.push(...audio.signals);
          spectrogram = audio.spectrogram;
          info.hasAudio = true; info.sampleRate = audio.contentRate ?? audio.sampleRate; info.channels = audio.channels;
          if (kind === 'audio') info.duration = ab.duration;
          if (kind === 'audio' && ab.duration < QUALITY.minAudioSec) limits.push({ code: 'too-short', blocking: true, detail: `${ab.duration.toFixed(1)} s` });
        } else if (kind === 'audio') throw new Error('decode: audio');
      }
      if (kind === 'video') {
        const env = audio ? ((t: number) => { const i = Math.max(0, Math.min(audio.env.length - 1, Math.round(t * 100))); return audio.env[i]; }) : null;
        const va: VideoAnalysis = await analyzeVideo(previewUrl, progress, env, true);
        info.width = va.width; info.height = va.height; info.duration = va.duration; info.frameCount = va.frames.length; info.fps = undefined;
        info.hasAudio = !!audio;
        if (va.duration < QUALITY.minVideoSec || va.frames.length < QUALITY.minFrames) limits.push({ code: 'too-short', blocking: true, detail: `${va.duration.toFixed(1)} s` });
        if (Math.min(va.width, va.height) < QUALITY.minSide) limits.push({ code: 'low-res', blocking: true, detail: `${va.width}×${va.height}` });
        if (va.repeatedFrames > 0.3) limits.push({ code: 'partial-decode', blocking: true, detail: `${Math.round(va.repeatedFrames * 100)}%` });
        frames = va.frames; series = va.series;
        progress('stage.ocr', 92);
        ocr = await scanMargins(va.ocrCanvases);
        signals.push(...va.signals);
        // pixel forensics on a representative frame, with reduced weight (video codecs erase most fine-grained cues)
        if (va.keyCanvas) {
          const kctx = va.keyCanvas.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
          const kd = kctx.getImageData(0, 0, va.keyCanvas.width, va.keyCanvas.height);
          const ia = await analyzeImagePixels(va.keyCanvas, va.keyCanvas.width, va.keyCanvas.height, kd, toGray(kd), true);
          // lossy video codecs erase sensor noise / fine spectra, so only the periodicity test is kept (at half weight)
          for (const s of ia.signals.filter((x) => x.id === 'spectral.peaks')) { s.weight *= 0.5; signals.push(s); }
          residualUrl = ia.residualUrl;
        }
        if (!va.signals.some((s) => s.pillar === 'face')) notes.push('note.noFace');
      } else if (audio) {
        frames = [];
        series = [{ label: 'envelope', values: Array.from(audio.env).filter((_, i) => i % 5 === 0) }];
      }
    }
  } catch (e) {
    // The file passed validation but could not be decoded/analysed. That is not a verdict either way: report it as
    // "cannot determine" with the reason, keeping whatever metadata could be read.
    console.warn('[VeritasAI] media could not be analysed', e);
    limits.push({ code: 'decode-failed', blocking: true, detail: (e as Error).message });
  } finally {
    progress('stage.fusing', 96);
  }

  const providers = await providersP;
  if (ocr) { if (ocr.available) signals.push(...ocrSignals(ocr)); else notes.push('note.ocrOff'); }
  const sensitivity = opts.sensitivity ?? 'balanced';
  if (providers.some((p) => !p.ok)) limits.push({ code: 'provider-failed', blocking: false, detail: providers.filter((p) => !p.ok).map((p) => p.providerName).join(', ') });
  const fused = fuse(signals, providers, kind, sensitivity, limits);
  const cleanNotes = [...fused.notes, ...notes];
  if (providers.some((p) => !p.ok)) cleanNotes.push('note.providerFailed');
  if (meta.editedBy.length) cleanNotes.push('note.edited');
  progress('stage.done', 100);

  const res: AnalysisResult = {
    id: newId(), createdAt: Date.now(), info,
    verdict: fused.verdict, aiPercent: fused.aiPercent, realPercent: fused.realPercent, confidence: fused.confidence,
    confidenceLevel: fused.confidenceLevel, lean: fused.lean, // When the pixels could not be decoded, a metadata-only reading is not a meaningful AI/real score
    // (unless the metadata itself is decisive), so the UI shows "no score" instead of a 50/50.
    scored: providers.some((p) => p.ok) || (limits.some((l) => l.code === 'decode-failed')
      ? signals.some((s) => s.assessed && !!s.definitive)
      : signals.some((s) => s.assessed && s.weight >= 0.1)),
    limits: [...limits, ...fused.addedLimits],
    mode: fused.mode, pillars: fused.pillars, signals, providers, frames, series, spectrogram,
    residualUrl, elaUrl, previewUrl, sensitivity, rule: fused.rule, strongFamilies: fused.strongFamilies, ocrText: ocr?.text, sampleOf: opts.sampleOf, notes: cleanNotes, durationMs: Math.round(performance.now() - t0),
  };
  return res;
}
