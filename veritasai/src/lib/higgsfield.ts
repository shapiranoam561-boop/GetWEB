import { getRuntimeConfig } from './providers';

/**
 * Higgsfield bridge (browser side). The browser never holds Higgsfield credentials: it talks to the VeritasAI proxy
 * (server/higgsfield.mjs), which submits the generation, polls it and streams the finished asset back. The asset is then
 * handed to the scanner exactly like a dropped file, with "expected: AI" attached so the result can be checked.
 */
export interface HfPreset {
  id: string;
  /** i18n key for the label */
  label: string;
  kind: 'image' | 'video';
  aspect: string;
  /** which forensic check this asset is designed to stress */
  stresses: string[];
  prompt: string;
}

/** Prompt bridge: each preset produces media that exercises one family of AI-generation signatures. */
export const HF_PRESETS: HfPreset[] = [
  { id: 'portrait', label: 'lab.p.portrait', kind: 'image', aspect: '4:5', stresses: ['skin', 'eyes', 'frequency'],
    prompt: 'Candid smartphone photo of a young woman with freckles by a cafe window, soft daylight, shallow depth of field, realistic skin texture' },
  { id: 'hands', label: 'lab.p.hands', kind: 'image', aspect: '4:5', stresses: ['anatomy'],
    prompt: 'Photorealistic close-up of two hands holding a ceramic coffee mug, all fingers clearly visible, wooden table, morning light, shot on a phone' },
  { id: 'text', label: 'lab.p.text', kind: 'image', aspect: '4:5', stresses: ['text'],
    prompt: 'Street photo of a small bakery storefront with a hand-painted shop sign and a chalkboard menu with prices, overcast afternoon, realistic' },
  { id: 'eyes', label: 'lab.p.eyes', kind: 'image', aspect: '1:1', stresses: ['eyes'],
    prompt: 'Extreme close-up portrait of a face, a window reflected in both eyes, eyelashes and skin pores visible, photorealistic macro photo' },
  { id: 'glass', label: 'lab.p.glass', kind: 'image', aspect: '4:5', stresses: ['lighting', 'frequency'],
    prompt: 'Product photo of a glass perfume bottle and a polished chrome watch on marble, reflections and shadows, studio lighting, photorealistic' },
  { id: 'motion', label: 'lab.p.motion', kind: 'video', aspect: '9:16', stresses: ['motion', 'expression'],
    prompt: 'A person talking to the camera in a kitchen, natural head movement and blinking, handheld phone video, 5 seconds' },
];

export interface HfStatus { reachable: boolean; configured: boolean; mock: boolean; models: string[]; base?: string }
export interface HfJob { id: string; status: 'queued' | 'running' | 'completed' | 'failed'; url?: string; mime?: string; error?: string }

const proxyBase = () => {
  const env = import.meta.env as Record<string, string | undefined>;
  const b = getRuntimeConfig().proxyUrl || env.VITE_VERITAS_PROXY_URL || '';
  return b.replace(/\/$/, '');
};

export async function hfStatus(): Promise<HfStatus> {
  const base = proxyBase();
  if (!base) return { reachable: false, configured: false, mock: false, models: [] };
  try {
    const r = await fetch(`${base}/higgsfield/status`);
    const j = await r.json();
    return { reachable: true, configured: !!j.configured, mock: !!j.mock, models: j.models ?? [], base };
  } catch { return { reachable: false, configured: false, mock: false, models: [], base }; }
}

export async function hfGenerate(p: { prompt: string; aspect: string; kind: 'image' | 'video'; model?: string }): Promise<string> {
  const r = await fetch(`${proxyBase()}/higgsfield/generate`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt: p.prompt, aspect_ratio: p.aspect, kind: p.kind, model: p.model || undefined }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.id) throw new Error(j.error || `HTTP ${r.status}`);
  return j.id as string;
}

/** Poll until the job is terminal. `onTick` receives every intermediate state for the progress UI. */
export async function hfWait(id: string, onTick: (j: HfJob) => void, signal?: AbortSignal, timeoutMs = 10 * 60_000): Promise<HfJob> {
  const t0 = Date.now();
  let delay = 700;
  while (Date.now() - t0 < timeoutMs) {
    if (signal?.aborted) throw new Error('cancelled');
    const r = await fetch(`${proxyBase()}/higgsfield/jobs/${encodeURIComponent(id)}`, { signal });
    const j = (await r.json().catch(() => ({}))) as HfJob & { error?: string };
    if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
    onTick(j);
    if (j.status === 'completed' || j.status === 'failed') return j;
    await new Promise((res) => setTimeout(res, delay));
    delay = Math.min(4000, delay * 1.4);
  }
  throw new Error('timed out');
}

/** Asset pipeline: download the finished media and wrap it as a File the scanner can stage. */
export async function hfFetchAsset(job: HfJob, preset: HfPreset): Promise<File> {
  if (!job.url) throw new Error('job has no output');
  const href = job.url.startsWith('app:') ? new URL(job.url.slice(4), document.baseURI).href
    : /^https?:/.test(job.url) ? job.url : `${proxyBase()}${job.url}`;
  const r = await fetch(href);
  if (!r.ok) throw new Error(`asset HTTP ${r.status}`);
  const blob = await r.blob();
  const type = blob.type || job.mime || (preset.kind === 'video' ? 'video/mp4' : 'image/png');
  const ext = /png/.test(type) ? 'png' : /jpe?g/.test(type) ? 'jpg' : /webp/.test(type) ? 'webp' : /webm/.test(type) ? 'webm' : 'mp4';
  return new File([blob], `higgsfield-${preset.id}-${job.id.slice(-6)}.${ext}`, { type });
}
