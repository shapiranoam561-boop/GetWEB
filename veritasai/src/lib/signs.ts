import type { AnalysisResult, ProviderOutcome, Signal } from './types';

/** Plain-language reason for a failed detection API call. */
export const providerError = (p: ProviderOutcome, t: (k: string, x?: Record<string, string | number>) => string) =>
  p.error?.startsWith('pe.') ? t(p.error, { x: p.errorDetail ?? '' }) : (p.error ?? '');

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
/** A check that could not give a clear answer: it could not run, or its reading was ambiguous. Never merged with found/clear. */
export interface Unverified { id: string; group: SignGroup; text: string; detail?: string }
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
      if (s.id === 'meta.provenance') text = t(s.definitive === 'ai' ? 'why.aiMeta' : 'why.aiEdit', { x: s.measurement });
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

/**
 * Checks that are "unable to verify": signals that could not be assessed, readings in the ambiguous band, and whole
 * groups of checks that could not run for this file (no face, no audio track, no metadata, OCR or API unavailable).
 */
export function unverifiedFor(r: AnalysisResult, t: T): Unverified[] {
  const out: Unverified[] = [];
  const kind = r.info.kind;
  for (const s of r.signals) {
    if (s.id === 'watermark.none') continue;
    if (s.id === 'meta.provenance' && (!s.assessed || s.weight < 0.15) && !s.definitive) {
      out.push({ id: s.id, group: 'meta', text: t('un.noMeta') });
      continue;
    }
    if (!s.assessed) { out.push({ id: s.id, group: groupOf(s.id), text: t('un.notMeasured', { x: t(s.titleKey) }), detail: s.measurement }); continue; }
    if (s.weight >= 0.1 && s.aiScore > 0.45 && s.aiScore < 0.65) out.push({ id: s.id, group: groupOf(s.id), text: t('un.ambiguous', { x: t(s.titleKey) }), detail: s.measurement });
  }
  if (kind !== 'audio' && r.notes.includes('note.noFace')) out.push({ id: 'ctx.noFace', group: 'face', text: t('un.noFace') });
  const undecoded = r.limits.some((l) => l.code === 'decode-failed');
  if (kind === 'video' && !r.info.hasAudio && !undecoded) out.push({ id: 'ctx.noAudio', group: 'voice', text: t('un.noAudio') });
  if (r.notes.includes('note.ocrOff')) out.push({ id: 'ctx.ocr', group: 'meta', text: t('un.ocrOff') });
  for (const p of r.providers.filter((x) => !x.ok)) out.push({ id: `ctx.api.${p.providerId}`, group: 'signatures', text: `${t('un.provider', { x: p.providerName })} — ${providerError(p, t)}`, detail: p.errorDetail });
  if (r.limits.some((l) => l.code === 'decode-failed')) out.push({ id: 'ctx.decode', group: kind === 'audio' ? 'voice' : 'signatures', text: t('un.decode') });
  return out;
}

/** Which evidence groups can apply at all to a media kind (anything else is "not applicable", not "unable to verify"). */
export function groupApplies(g: SignGroup, kind: 'image' | 'video' | 'audio'): boolean {
  if (kind === 'image') return g !== 'voice' && g !== 'motion';
  if (kind === 'audio') return g === 'voice' || g === 'meta';
  return true;
}

export interface GroupStatus { group: SignGroup; applies: boolean; found: number; clear: number; unverified: number }
export function groupStatus(r: AnalysisResult, found: Sign[], clear: Sign[], unv: Unverified[]): GroupStatus[] {
  return GROUPS.map((g) => ({
    group: g, applies: groupApplies(g, r.info.kind),
    found: found.filter((s) => groupOf(s.id) === g).length,
    clear: clear.filter((s) => groupOf(s.id) === g).length,
    unverified: unv.filter((u) => u.group === g).length,
  }));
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
