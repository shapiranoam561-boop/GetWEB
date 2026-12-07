import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';
import { fmt } from '../math';
import type { Signal } from '../types';
import { mk } from './image';

/**
 * Hand anatomy check. MediaPipe's hand landmarker fits a 21-point skeleton in metric world space; we test the fitted
 * finger proportions against human anthropometry (index ≈ ring ≈ 0.9–1.0 × middle, little ≈ 0.7–0.85 × middle,
 * no finger longer than 1.25 × middle) and impossible joint angles. Generators that draw extra / fused / rubbery fingers
 * force the fit into implausible proportions. The landmarker regularises hands, so this check is conservative by design.
 */
let handP: Promise<HandLandmarker | null> | null = null;
function getHands(): Promise<HandLandmarker | null> {
  if (!handP) handP = (async () => {
    try {
      const fileset = await FilesetResolver.forVisionTasks(new URL('mediapipe/wasm', document.baseURI).href);
      return await HandLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: new URL('mediapipe/hand_landmarker.task.txt', document.baseURI).href, delegate: 'CPU' },
        runningMode: 'IMAGE', numHands: 4, minHandDetectionConfidence: 0.55, minHandPresenceConfidence: 0.55,
      });
    } catch (e) { console.warn('[VeritasAI] hand landmarker unavailable', e); return null; }
  })();
  return handP;
}

type P = { x: number; y: number; z: number };
const len = (a: P, b: P) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const chain = (w: P[], ids: number[]) => ids.slice(1).reduce((s, id, i) => s + len(w[ids[i]], w[id]), 0);
const angle = (a: P, b: P, c: P) => {
  const u = { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z }, v = { x: c.x - b.x, y: c.y - b.y, z: c.z - b.z };
  return (Math.acos(Math.max(-1, Math.min(1, (u.x * v.x + u.y * v.y + u.z * v.z) / (Math.hypot(u.x, u.y, u.z) * Math.hypot(v.x, v.y, v.z) + 1e-9)))) * 180) / Math.PI;
};

export async function handSignals(src: HTMLCanvasElement): Promise<Signal[]> {
  const hl = await getHands();
  if (!hl) return [];
  let r;
  try { r = hl.detect(src); } catch { return []; }
  if (!r.landmarks.length) return [];
  const issues: string[] = [];
  let region: Signal['region'];
  r.worldLandmarks.forEach((w, h) => {
    const mid = chain(w, [9, 10, 11, 12]);
    const ratios = { index: chain(w, [5, 6, 7, 8]) / mid, ring: chain(w, [13, 14, 15, 16]) / mid, little: chain(w, [17, 18, 19, 20]) / mid };
    const bad: string[] = [];
    if (ratios.index < 0.62 || ratios.index > 1.25) bad.push(`index/middle ${fmt(ratios.index, 2)}`);
    if (ratios.ring < 0.65 || ratios.ring > 1.25) bad.push(`ring/middle ${fmt(ratios.ring, 2)}`);
    if (ratios.little < 0.45 || ratios.little > 1.05) bad.push(`little/middle ${fmt(ratios.little, 2)}`);
    // a finger folded back on itself (< 35° interior angle at a joint) is anatomically impossible
    for (const f of [[5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16], [17, 18, 19, 20]]) {
      for (let k = 1; k < 3; k++) if (angle(w[f[k - 1]], w[f[k]], w[f[k + 1]]) < 35) { bad.push('joint folded > 145°'); break; }
    }
    if (bad.length) {
      issues.push(`hand ${h + 1}: ${bad.join(', ')}`);
      const im = r.landmarks[h];
      const xs = im.map((p) => p.x), ys = im.map((p) => p.y);
      region = { x: Math.min(...xs) - 0.02, y: Math.min(...ys) - 0.02, w: Math.max(...xs) - Math.min(...xs) + 0.04, h: Math.max(...ys) - Math.min(...ys) + 0.04, label: 'hand' };
    }
  });
  const n = r.landmarks.length;
  if (issues.length) return [mk('gen.hands', 0.82, 0.4, 'medium', issues.join(' · '), 'ex.handsOdd', true, 'visual', region)];
  return [mk('gen.hands', 0.32, 0.2, 'info', `${n} hand${n > 1 ? 's' : ''} · finger proportions within human range`, 'ex.handsOk', true)];
}
