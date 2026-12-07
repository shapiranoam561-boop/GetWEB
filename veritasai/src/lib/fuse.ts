import { clamp, splitPercent } from './math';
import type { AnalysisResult, MediaKind, Pillar, PillarResult, ProviderOutcome, Sensitivity, Signal, Verdict } from './types';

export const PILLARS: Pillar[] = ['face', 'audio', 'visual', 'temporal'];
const PILLAR_WEIGHT: Record<Pillar, number> = { visual: 1.0, face: 0.85, temporal: 0.85, audio: 0.65 };

const logit = (p: number) => Math.log(p / (1 - p));
const sigmoid = (z: number) => 1 / (1 + Math.exp(-z));

/**
 * Signals that measure the SAME physical phenomenon share a family. Smartphone denoising, beauty smoothing, HDR fusion and
 * social-media re-encoding all move the whole "smooth" family together, so they can never count as independent proof.
 */
const FAMILY: Record<string, string> = {
  'spectral.peaks': 'periodic', 'spectral.rolloff': 'smooth', 'noise.level': 'smooth', 'texture.plastic': 'smooth', 'face.skin': 'smooth', 'face.noiseMismatch': 'smooth',
  'noise.uniformity': 'consistency', 'compression.ela': 'consistency',
  'face.catchlight': 'geometry', 'face.iris': 'geometry', 'face.lighting': 'geometry', 'face.neck': 'geometry',
  'temporal.flicker': 'temporal', 'temporal.texture': 'temporal', 'temporal.warp': 'temporal', 'temporal.blur': 'temporal', 'face.identity': 'temporal', 'face.jitter': 'temporal',
  'face.blink': 'blink', 'face.lipsync': 'lipsync',
  'audio.cutoff': 'a-cutoff', 'audio.pitch': 'a-pitch', 'audio.roomtone': 'a-room', 'audio.dynamics': 'a-dyn',
  'watermark.aibrand': 'wm',
  'gen.grid': 'fingerprint', 'gen.alignment': 'alignment', 'gen.text': 'text', 'gen.hands': 'anatomy', 'gen.teeth': 'anatomy',
};
export const familyOf = (id: string) => FAMILY[id] ?? id;

/**
 * Evidence pooling in log-odds space. Contributions add (naive-Bayes style) but are damped by sqrt(1+Σw) because forensic
 * signals are correlated. "Looks natural" signals are down-weighted (×0.75): absence of an artefact is weaker evidence than its presence.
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
  rule: AnalysisResult['rule'];
  strongFamilies: string[];
}

export function fuse(signals: Signal[], providers: ProviderOutcome[], kind: MediaKind, sens: Sensitivity = 'balanced'): Fused {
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
  const stat = zDen ? sigmoid(zNum / zDen) : 0.5;
  const coverage = massDen ? massNum / massDen : 0;

  // ---- independent strong families (what "multiple independent forensic indicators" means in code)
  const strong = signals.filter((s) => s.assessed && !s.definitive && s.weight >= 0.3 && s.aiScore >= 0.8);
  const strongFamilies = [...new Set(strong.map((s) => familyOf(s.id)))];
  const defAi = signals.some((s) => s.assessed && s.definitive === 'ai');
  const defReal = signals.some((s) => s.assessed && s.definitive === 'real') || signals.some((s) => s.id === 'watermark.camera' && s.assessed && s.weight >= 0.9);

  const fingerprint = signals.find((s) => s.assessed && familyOf(s.id) === 'fingerprint' && s.aiScore >= 0.75);
  let pLocal = stat, rule: Fused['rule'] = 'multi-family';
  if (defAi) {
    pLocal = Math.max(stat, 0.97); rule = 'definitive-ai'; notes.push('note.definitiveProvenance');
    if (defReal) notes.push('note.conflict');
  } else if (defReal) {
    const visual = pillars.visual.applicable ? pillars.visual.aiPercent : 0;
    // genuine camera hardware proof: a forged EXIF is only trusted when pixels do not independently scream synthetic
    pLocal = strongFamilies.length >= 2 && visual >= 85 ? Math.min(stat, 0.4) : Math.max(0.02, Math.min(stat * 0.3, 0.12));
    rule = 'definitive-real'; notes.push('note.cameraProof');
  } else if (fingerprint) {
    // a verified generator lattice is specific evidence, not a generic "too smooth" indicator: it may carry the verdict alone
    const s = clamp((fingerprint.aiScore - 0.75) / 0.2);
    pLocal = Math.max(stat, 0.62 + 0.33 * s); rule = 'fingerprint'; notes.push('note.fingerprint');
  } else if (sens === 'balanced') {
    // burden of proof: smoothing / compression / HDR alone never convicts a photo
    if (strongFamilies.length === 0) { pLocal = stat * 0.4; rule = 'burden-clean'; if (stat > 0.5) notes.push('note.cleanCapped'); }
    else if (strongFamilies.length === 1) {
      pLocal = Math.min(stat * 0.8, 0.55); rule = 'burden-single'; notes.push('note.oneFamily');
      // GAN-portrait alignment is a meaningful but non-unique cue: never "authentic", never "AI" on its own
      if (strongFamilies[0] === 'alignment') { pLocal = 0.5; notes.push('note.alignment'); }
    }
  } else {
    // strict forensic: trust the raw statistics, but soft cues (smoothing, periodicity) alone may raise suspicion, not convict
    rule = 'strict';
    const SOFT = ['smooth', 'periodic', 'consistency'];
    const specific = strongFamilies.filter((f) => !SOFT.includes(f));
    if (specific.length === 0 && strongFamilies.length < 2) pLocal = Math.min(stat, 0.54);
  }

  const ok = providers.filter((p) => p.ok && typeof p.aiProbability === 'number');
  let p = pLocal, mode: Fused['mode'] = 'heuristic';
  if (ok.length) {
    const api = ok.reduce((a, b) => a + (b.aiProbability as number), 0) / ok.length;
    p = defAi ? Math.max(api, pLocal) : 0.75 * api + 0.25 * pLocal;
    mode = 'hybrid';
  }
  p = clamp(p, 0.005, 0.995);
  const { ai, real } = splitPercent(p);
  const base = Math.abs(2 * p - 1);
  let confidence = Math.round(100 * clamp(base * (0.55 + 0.45 * clamp(coverage * 1.2))));
  if (mode === 'heuristic' && !defAi && !defReal) confidence = Math.min(confidence, 90);
  if (defAi || defReal) confidence = Math.max(confidence, defAi ? 94 : 88);
  if (mode === 'hybrid') confidence = Math.min(99, confidence + 6);

  const hiT = sens === 'strict' ? 0.55 : 0.58, loT = sens === 'strict' ? 0.45 : 0.42;
  let verdict: Verdict = p >= hiT ? 'ai' : p <= loT ? 'authentic' : 'inconclusive';
  if (!defAi && !defReal && mode === 'heuristic') {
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
  return { verdict, aiPercent: ai, realPercent: real, confidence, mode, pillars, localP: pLocal, notes, rule, strongFamilies };
}
