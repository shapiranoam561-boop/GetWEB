import type { MediaInfo, ProviderOutcome } from '../types';

/**
 * Pluggable detection back-ends. A provider turns a media file into a single
 * probability that it is AI-generated (0..1). Providers never see the local
 * heuristics; VeritasAI fuses both (see fuse.ts).
 *
 * Configure with Vite env vars (see .env.example):
 *   VITE_VERITAS_PROXY_URL   → server/proxy.mjs (recommended: keeps API secrets server-side)
 *   VITE_VERITAS_CUSTOM_URL  → your own inference endpoint (+ optional VITE_VERITAS_CUSTOM_KEY)
 *   VITE_SIGHTENGINE_USER / VITE_SIGHTENGINE_SECRET   (direct; secrets ship to the browser — dev only)
 *   VITE_HIVE_API_KEY                                   (direct; dev only)
 */
export interface DetectionProvider {
  id: string;
  name: string;
  kinds: ('image' | 'video' | 'audio')[];
  isConfigured(): boolean;
  detect(file: File, info: MediaInfo, signal?: AbortSignal): Promise<ProviderOutcome>;
}

const env = import.meta.env as Record<string, string | undefined>;
const RUNTIME_KEY = 'veritas.runtime';

export interface RuntimeConfig { proxyUrl?: string; customUrl?: string; customKey?: string }
export function getRuntimeConfig(): RuntimeConfig {
  try { return JSON.parse(localStorage.getItem(RUNTIME_KEY) || '{}'); } catch { return {}; }
}
export function setRuntimeConfig(c: RuntimeConfig) { localStorage.setItem(RUNTIME_KEY, JSON.stringify(c)); }

/** Tolerant normaliser for the various response shapes providers use. */
export function extractProbability(j: unknown): number | undefined {
  const o = j as Record<string, unknown> | undefined;
  if (!o || typeof o !== 'object') return undefined;
  for (const k of ['ai_probability', 'aiProbability', 'ai_generated', 'score', 'probability', 'fake_probability']) {
    const v = o[k];
    if (typeof v === 'number') return v > 1 ? v / 100 : v;
  }
  const t = o.type as Record<string, unknown> | undefined; // Sightengine
  if (t && typeof t.ai_generated === 'number') return t.ai_generated;
  const st = (o.status as { response?: { output?: { classes?: { class: string; score: number }[] }[] } }[] | undefined)?.[0]; // Hive
  const cls = st?.response?.output?.[0]?.classes;
  const hit = cls?.find((c) => /^(ai_generated|deepfake|fake)$/i.test(c.class));
  if (hit) return hit.score;
  return undefined;
}

async function post(name: string, id: string, url: string, form: FormData, headers: Record<string, string>, signal?: AbortSignal): Promise<ProviderOutcome> {
  const t0 = performance.now();
  try {
    const r = await fetch(url, { method: 'POST', body: form, headers, signal });
    const text = await r.text();
    let j: unknown; try { j = JSON.parse(text); } catch { j = text; }
    if (!r.ok) return { providerId: id, providerName: name, ok: false, error: `HTTP ${r.status}: ${typeof j === 'string' ? j.slice(0, 140) : ((j as { error?: string })?.error ?? 'request failed')}`, latencyMs: performance.now() - t0 };
    const p = extractProbability(j);
    if (p === undefined) return { providerId: id, providerName: name, ok: false, error: 'Unrecognised response shape', raw: j, latencyMs: performance.now() - t0 };
    return { providerId: id, providerName: name, ok: true, aiProbability: Math.min(1, Math.max(0, p)), raw: j, latencyMs: performance.now() - t0 };
  } catch (e) {
    return { providerId: id, providerName: name, ok: false, error: (e as Error).name === 'AbortError' ? 'aborted' : (e as Error).message, latencyMs: performance.now() - t0 };
  }
}

const proxy: DetectionProvider = {
  id: 'proxy', name: 'VeritasAI proxy', kinds: ['image', 'video', 'audio'],
  isConfigured: () => !!(getRuntimeConfig().proxyUrl || env.VITE_VERITAS_PROXY_URL),
  detect(file, info, signal) {
    const base = (getRuntimeConfig().proxyUrl || env.VITE_VERITAS_PROXY_URL || '').replace(/\/$/, '');
    const f = new FormData(); f.append('media', file, file.name); f.append('kind', info.kind);
    return post('Proxy (server-side keys)', 'proxy', `${base}/api/detect`, f, {}, signal);
  },
};

const custom: DetectionProvider = {
  id: 'custom', name: 'Custom endpoint', kinds: ['image', 'video', 'audio'],
  isConfigured: () => !!(getRuntimeConfig().customUrl || env.VITE_VERITAS_CUSTOM_URL),
  detect(file, info, signal) {
    const rc = getRuntimeConfig();
    const url = rc.customUrl || env.VITE_VERITAS_CUSTOM_URL || '';
    const key = rc.customKey || env.VITE_VERITAS_CUSTOM_KEY;
    const f = new FormData(); f.append('file', file, file.name); f.append('media', file, file.name); f.append('kind', info.kind);
    return post('Custom endpoint', 'custom', url, f, key ? { Authorization: `Bearer ${key}` } : {}, signal);
  },
};

const sightengine: DetectionProvider = {
  id: 'sightengine', name: 'Sightengine (direct)', kinds: ['image'],
  isConfigured: () => !!(env.VITE_SIGHTENGINE_USER && env.VITE_SIGHTENGINE_SECRET),
  detect(file, info, signal) {
    if (info.kind !== 'image') return Promise.resolve({ providerId: 'sightengine', providerName: 'Sightengine', ok: false, error: 'image only' });
    const f = new FormData(); f.append('media', file, file.name); f.append('models', 'genai');
    f.append('api_user', env.VITE_SIGHTENGINE_USER as string); f.append('api_secret', env.VITE_SIGHTENGINE_SECRET as string);
    return post('Sightengine', 'sightengine', 'https://api.sightengine.com/1.0/check.json', f, {}, signal);
  },
};

const hive: DetectionProvider = {
  id: 'hive', name: 'Hive (direct)', kinds: ['image'],
  isConfigured: () => !!env.VITE_HIVE_API_KEY,
  detect(file, info, signal) {
    if (info.kind !== 'image') return Promise.resolve({ providerId: 'hive', providerName: 'Hive', ok: false, error: 'image only' });
    const f = new FormData(); f.append('media', file, file.name);
    return post('Hive', 'hive', 'https://api.thehive.ai/api/v2/task/sync', f, { Authorization: `Token ${env.VITE_HIVE_API_KEY}` }, signal);
  },
};

export const ALL_PROVIDERS: DetectionProvider[] = [proxy, custom, sightengine, hive];
export const configuredProviders = () => ALL_PROVIDERS.filter((p) => p.isConfigured());

export async function runProviders(file: File, info: MediaInfo, signal?: AbortSignal): Promise<ProviderOutcome[]> {
  const ps = configuredProviders().filter((p) => p.kinds.includes(info.kind));
  return Promise.all(ps.map((p) => p.detect(file, info, signal)));
}
