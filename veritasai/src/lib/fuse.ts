import { clamp, splitPercent } from './math';
import type { MediaKind, Pillar, PillarResult, ProviderOutcome, Signal, Verdict } from './types';

export const PILLARS: Pillar[] = ['face', 'audio', 'visual', 'temporal'];
const PILLAR_WEIGHT: Record<Pillar, number> = { visual: 1.0, face: 0.85, temporal: 0.85, audio: 0.65 };

const logit = (p: number) => Math.log(p / (1 - p));
const sigmoid = (z: number) => 1 / (1 + Math.exp(-z));

/**
 * Evidence pooling in log-odds space. Each signal contributes w·logit(score); contributions add (naive-Bayes style) but are
 * damped by sqrt(1+Σw) because forensic signals are correlated. "Looks natural" signals are down-weighted (×0.75): the
 * absence of an artefact is weaker evidence than its presence, since a generator can simply not leave that artefact.
 */
export function pool(signals: Signal[]): { p: number; mass: number } {
  const act = signals.filter((s) => s.assessed && s.weight > 0);
  if (!act.length) return { p: 0.5, mass: 0 };
  let sw = 0, swl = 0;
  for (const s of act) {
    const w = s.weight * (s.aiScore < 0.5 ? 0.75 : 1);
    sw += w; swl += w * logit(clamp(s.aiScore, 0.03, 0.97));
  }
  return { p: sigmoid(swl / Math.sqrt(1 + sw)), mass: 1 - Math.exp(-sw / 1.5) };
}

export interface Fused {
  verdict: Verdict;
  aiPercent: number;
  realPercent: number;
  confidence: number;
  mode: 'heuristic' | 'hybrid' | 'api';
  pillars: Record<Pillar, PillarResult>;
  localP: number;
  notes: string[];
}

export function fuse(signals: Signal[], providers: ProviderOutcome[], kind: MediaKind): Fused {
  const notes: string[] = [];
  const pillars = {} as Record<Pillar, PillarResult>;
  let zNum = 0, zDen = 0, massNum = 0, massDen = 0;
  for (const pl of PILLARS) {
    const ss = signals.filter((s) => s.pillar === pl);
    const { p, mass } = pool(ss);
    const applicable = ss.some((s) => s.assessed && s.weight > 0);
    pillars[pl] = { pillar: pl, applicable, aiPercent: Math.round(p * 100), evidence: mass, signals: ss.map((s) => s.id) };
    if (applicable) {
      const w = PILLAR_WEIGHT[pl] * (0.25 + 0.75 * mass);
      zNum += w * logit(clamp(p, 0.03, 0.97)); zDen += w;
      massNum += PILLAR_WEIGHT[pl] * mass; massDen += PILLAR_WEIGHT[pl];
    }
  }
  let pLocal = zDen ? sigmoid(zNum / zDen) : 0.5;
  const coverage = massDen ? massNum / massDen : 0;
  const prov = signals.find((s) => s.id === 'meta.provenance');
  const definitive = !!prov && prov.assessed && prov.aiScore >= 0.95;
  if (definitive) { pLocal = Math.max(pLocal, 0.97); notes.push('note.definitiveProvenance'); }

  const ok = providers.filter((p) => p.ok && typeof p.aiProbability === 'number');
  let p = pLocal, mode: Fused['mode'] = 'heuristic';
  if (ok.length) {
    const api = ok.reduce((a, b) => a + (b.aiProbability as number), 0) / ok.length;
    p = definitive ? Math.max(api, pLocal) : 0.75 * api + 0.25 * pLocal;
    mode = 'hybrid';
  }
  p = clamp(p, 0.01, 0.99);
  const { ai, real } = splitPercent(p);
  const base = Math.abs(2 * p - 1);
  let confidence = Math.round(100 * clamp(base * (0.45 + 0.55 * clamp(coverage * 1.2))));
  if (mode === 'heuristic' && !definitive) confidence = Math.min(confidence, 88);
  if (definitive) confidence = Math.max(confidence, 94);
  if (mode === 'hybrid') confidence = Math.min(99, confidence + 6);

  let verdict: Verdict = p >= 0.58 ? 'ai' : p <= 0.42 ? 'authentic' : 'inconclusive';
  if (!definitive && mode === 'heuristic') {
    if (verdict === 'authentic' && coverage < 0.22) verdict = 'inconclusive';
    if (verdict === 'ai' && coverage < 0.2) verdict = 'inconclusive';
  }
  if (verdict === 'inconclusive') notes.push('note.inconclusive');
  if (mode === 'heuristic') notes.push('note.heuristic');
  const act = PILLARS.filter((x) => pillars[x].applicable);
  if (act.length > 1) {
    const hi = act.filter((x) => pillars[x].aiPercent >= 70), lo = act.filter((x) => pillars[x].aiPercent <= 30);
    if (hi.length && lo.length) notes.push('note.disagree');
  }
  if (kind === 'video' && !pillars.audio.applicable) notes.push('note.noAudio');
  return { verdict, aiPercent: ai, realPercent: real, confidence, mode, pillars, localP: pLocal, notes };
}
