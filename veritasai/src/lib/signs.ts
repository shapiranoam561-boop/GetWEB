import type { AnalysisResult, Signal } from './types';

export type SignCategory = 'provenance' | 'frequency' | 'texture' | 'skin' | 'eyes' | 'lighting' | 'anatomy' | 'text' | 'composition' | 'motion' | 'expression' | 'voice';

const CATEGORY: [RegExp, SignCategory][] = [
  [/^(meta\.|watermark\.)/, 'provenance'],
  [/^(spectral\.|gen\.grid)/, 'frequency'],
  [/^(noise\.|texture\.|compression\.)/, 'texture'],
  [/^face\.(skin|noiseMismatch|neck)/, 'skin'],
  [/^face\.(catchlight|iris)/, 'eyes'],
  [/^face\.lighting/, 'lighting'],
  [/^gen\.(hands|teeth)/, 'anatomy'],
  [/^gen\.text/, 'text'],
  [/^gen\.alignment/, 'composition'],
  [/^(temporal\.|face\.identity|face\.jitter)/, 'motion'],
  [/^face\.(blink|lipsync)/, 'expression'],
  [/^audio\./, 'voice'],
];
export const categoryOf = (id: string): SignCategory => CATEGORY.find(([rx]) => rx.test(id))?.[1] ?? 'texture';

export interface Sign { id: string; category: SignCategory; tone: 'ai' | 'real'; text: string; detail: string; strength: number; signal: Signal }
type T = (k: string, p?: Record<string, string | number>) => string;

/** Plain-language sentence for a signal in the direction it points; falls back to its title. */
export function phrase(s: Signal, tone: 'ai' | 'real', t: T): string {
  const k = `why.s.${s.id}.${tone}`;
  const v = t(k);
  return v !== k ? v : t(s.titleKey);
}

/**
 * Split the measured signals into concrete AI signs that were found and checks that came back clean.
 * Provenance (metadata, watermarks) is listed but never dominates: it is supporting evidence only.
 */
export function signsFor(r: AnalysisResult, t: T): { found: Sign[]; clear: Sign[] } {
  const found: Sign[] = [], clear: Sign[] = [];
  for (const s of r.signals) {
    if (!s.assessed || s.weight < 0.1) continue;
    const cat = categoryOf(s.id);
    if (s.id === 'watermark.none' || (s.id === 'meta.provenance' && !s.definitive && s.aiScore > 0.2 && s.aiScore < 0.8)) continue;
    const strength = Math.abs(s.aiScore - 0.5) * 2 * Math.min(1, s.weight * 1.4);
    if (s.aiScore >= 0.65) {
      let text = phrase(s, 'ai', t);
      if (s.id === 'meta.provenance') text = t('why.aiMeta', { x: s.measurement });
      if (s.id === 'watermark.ai' || s.id === 'watermark.aibrand') text = t(s.id === 'watermark.ai' ? 'why.aiWm' : 'why.aiBrand', { x: s.measurement });
      found.push({ id: s.id, category: cat, tone: 'ai', text, detail: s.measurement, strength, signal: s });
    } else if (s.aiScore <= 0.45) {
      let text = phrase(s, 'real', t);
      if (s.id === 'meta.provenance') text = t('why.camera', { x: s.measurement });
      if (s.id === 'watermark.camera') text = t('why.wmCamera', { x: s.measurement });
      clear.push({ id: s.id, category: cat, tone: 'real', text, detail: s.measurement, strength, signal: s });
    }
  }
  found.sort((a, b) => b.strength - a.strength);
  clear.sort((a, b) => b.strength - a.strength);
  return { found, clear };
}

/** Stage keys the engine reports, in the order a given media kind runs them. */
export const STAGES: Record<'image' | 'video' | 'audio', string[]> = {
  image: ['stage.metadata', 'stage.decode', 'stage.pixels', 'stage.face', 'stage.anatomy', 'stage.ocr', 'stage.fusing'],
  video: ['stage.metadata', 'stage.audio', 'stage.decode', 'stage.frames', 'stage.temporal', 'stage.face', 'stage.ocr', 'stage.fusing'],
  audio: ['stage.metadata', 'stage.audio', 'stage.fusing'],
};

/** The six user-facing groups behind the filter chips and the breakdown bars. */
export type SignGroup = 'signatures' | 'face' | 'voice' | 'meta' | 'lighting' | 'motion';
export const GROUPS: SignGroup[] = ['signatures', 'face', 'voice', 'meta', 'lighting', 'motion'];
export function groupOf(id: string): SignGroup {
  if (/^(meta\.|watermark\.)/.test(id)) return 'meta';
  if (/^audio\./.test(id)) return 'voice';
  if (/^(temporal\.|face\.(identity|jitter))/.test(id)) return 'motion';
  if (/^(face\.lighting|compression\.ela|noise\.uniformity)/.test(id)) return 'lighting';
  if (/^face\./.test(id)) return 'face';
  return 'signatures';
}

export interface GroupScore { group: SignGroup; checks: number; found: number; ai: number }
/** Weighted mean AI-likelihood per group, over the signals that were actually assessed. */
export function breakdown(r: AnalysisResult): GroupScore[] {
  return GROUPS.map((g) => {
    const ss = r.signals.filter((s) => s.assessed && s.weight >= 0.05 && groupOf(s.id) === g && s.id !== 'watermark.none');
    const w = ss.reduce((a, s) => a + s.weight, 0);
    const ai = w ? ss.reduce((a, s) => a + s.aiScore * s.weight, 0) / w : 0;
    return { group: g, checks: ss.length, found: ss.filter((s) => s.aiScore >= 0.65 && s.weight >= 0.1).length, ai };
  });
}
