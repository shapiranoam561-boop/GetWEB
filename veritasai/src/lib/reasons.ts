import type { AnalysisResult, Signal } from './types';

type T = (k: string, p?: Record<string, string | number>) => string;
export interface Reason { tone: 'real' | 'ai' | 'neutral'; text: string; }

const by = (r: AnalysisResult, id: string): Signal | undefined => r.signals.find((s) => s.id === id && s.assessed);
const clip = (s: string, n = 60) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/** Plain-language bullets explaining the verdict, strongest evidence first. */
export function reasonsFor(r: AnalysisResult, t: T): Reason[] {
  const out: Reason[] = [];
  const add = (tone: Reason['tone'], key: string, x?: string) => out.push({ tone, text: t(key, x === undefined ? undefined : { x }) });
  const prov = by(r, 'meta.provenance');
  const wmAi = by(r, 'watermark.ai'), wmCam = by(r, 'watermark.camera'), wmBrand = by(r, 'watermark.aibrand');
  const aiDeclared = prov?.definitive === 'ai' || !!wmAi;

  if (prov?.definitive === 'ai') add('ai', 'why.aiMeta', clip(prov.measurement));
  if (wmAi) add('ai', 'why.aiWm', clip(wmAi.measurement));
  if (wmBrand) add('ai', 'why.aiBrand', clip(wmBrand.measurement));
  if (prov && prov.definitive !== 'ai' && prov.aiScore < 0.2) add('real', 'why.camera', clip(prov.measurement, 90));
  if (wmCam) add('real', 'why.wmCamera', clip(wmCam.measurement));

  // natural-vs-synthetic pixel evidence (only the signals that actually say something)
  const ranked = r.signals
    .filter((s) => s.assessed && !s.definitive && !s.id.startsWith('meta.') && !s.id.startsWith('watermark.') && s.weight >= 0.2 && Math.abs(s.aiScore - 0.5) >= 0.2)
    .sort((a, b) => Math.abs(b.aiScore - 0.5) * b.weight - Math.abs(a.aiScore - 0.5) * a.weight);
  const aiSigs = ranked.filter((s) => s.aiScore > 0.5).slice(0, r.verdict === 'ai' ? 3 : 1);
  const realSigs = ranked.filter((s) => s.aiScore < 0.5).slice(0, r.verdict === 'ai' ? 1 : 3);
  const phrase = (s: Signal, tone: 'ai' | 'real') => {
    const k = `why.s.${s.id}.${tone}`; const v = t(k);
    return v !== k ? v : `${t(s.titleKey)} — ${clip(s.measurement, 70)}`;
  };
  for (const s of aiSigs) add('ai', 'why.sig', phrase(s, 'ai'));
  for (const s of realSigs) add('real', 'why.sig', phrase(s, 'real'));

  if (!aiDeclared && r.info.kind !== 'audio') add('real', 'why.noMarks');
  if (r.verdict === 'authentic' && !prov?.definitive && (r.rule === 'burden-clean' || r.rule === 'burden-single') && r.signals.some((s) => s.assessed && s.aiScore >= 0.8)) add('neutral', 'why.social');
  if (r.verdict === 'inconclusive') add('neutral', 'why.mixed');
  return out.slice(0, 6);
}
