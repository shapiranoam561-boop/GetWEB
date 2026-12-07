#!/usr/bin/env node
/**
 * VeritasAI detection proxy — keeps third-party API secrets on the server.
 *
 *   node server/proxy.mjs            (reads .env.server or the process environment)
 *
 * POST /api/detect  multipart: media=<file>, kind=image|video|audio
 *   → { ai_probability: 0..1, providers: [{ id, ok, ai_probability?, error? }] }
 * GET  /health
 * /higgsfield/*   Higgsfield generation bridge — see server/higgsfield.mjs
 *
 * Providers are enabled by environment variables:
 *   SIGHTENGINE_USER, SIGHTENGINE_SECRET   Sightengine "genai" model (images)
 *   HIVE_API_KEY                           Hive AI-generated-content classifier (images)
 *   CUSTOM_UPSTREAM_URL [, CUSTOM_UPSTREAM_KEY]   any endpoint returning {ai_probability} (all media kinds)
 *   PORT (8787)  ALLOW_ORIGIN (*)  MAX_MB (100)
 */
import http from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { Readable } from 'node:stream';
import { handleHiggsfield } from './higgsfield.mjs';

if (existsSync('.env.server')) {
  for (const line of readFileSync('.env.server', 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}
const env = process.env;
const PORT = +(env.PORT || 8787);
const MAX = +(env.MAX_MB || 100) * 1024 * 1024;

const probOf = (j) => {
  if (!j || typeof j !== 'object') return undefined;
  for (const k of ['ai_probability', 'aiProbability', 'ai_generated', 'score', 'probability']) if (typeof j[k] === 'number') return j[k] > 1 ? j[k] / 100 : j[k];
  if (j.type && typeof j.type.ai_generated === 'number') return j.type.ai_generated; // Sightengine
  const cls = j.status?.[0]?.response?.output?.[0]?.classes; // Hive
  const hit = cls?.find((c) => /^(ai_generated|deepfake|fake)$/i.test(c.class));
  return hit?.score;
};

const providers = [
  { id: 'sightengine', kinds: ['image'], on: () => env.SIGHTENGINE_USER && env.SIGHTENGINE_SECRET,
    call: async (file) => { const f = new FormData(); f.append('media', file, file.name || 'media'); f.append('models', 'genai'); f.append('api_user', env.SIGHTENGINE_USER); f.append('api_secret', env.SIGHTENGINE_SECRET);
      return fetch('https://api.sightengine.com/1.0/check.json', { method: 'POST', body: f }); } },
  { id: 'hive', kinds: ['image'], on: () => env.HIVE_API_KEY,
    call: async (file) => { const f = new FormData(); f.append('media', file, file.name || 'media');
      return fetch('https://api.thehive.ai/api/v2/task/sync', { method: 'POST', body: f, headers: { Authorization: `Token ${env.HIVE_API_KEY}` } }); } },
  { id: 'custom', kinds: ['image', 'video', 'audio'], on: () => env.CUSTOM_UPSTREAM_URL,
    call: async (file, kind) => { const f = new FormData(); f.append('file', file, file.name || 'media'); f.append('media', file, file.name || 'media'); f.append('kind', kind);
      return fetch(env.CUSTOM_UPSTREAM_URL, { method: 'POST', body: f, headers: env.CUSTOM_UPSTREAM_KEY ? { Authorization: `Bearer ${env.CUSTOM_UPSTREAM_KEY}` } : {} }); } },
];

const cors = { 'Access-Control-Allow-Origin': env.ALLOW_ORIGIN || '*', 'Access-Control-Allow-Methods': 'POST, GET, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' };
const send = (res, code, body) => { res.writeHead(code, { 'Content-Type': 'application/json', ...cors }); res.end(JSON.stringify(body)); };

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
  if (req.url === '/health') return send(res, 200, { ok: true, providers: providers.filter((p) => p.on()).map((p) => p.id), higgsfield: !!(env.HIGGSFIELD_MOCK === '1' || (env.HIGGSFIELD_API_KEY && env.HIGGSFIELD_API_SECRET)) });
  if (await handleHiggsfield(req, res, send)) return;
  if (req.method !== 'POST' || req.url !== '/api/detect') return send(res, 404, { error: 'not found' });
  try {
    if (+(req.headers['content-length'] || 0) > MAX) return send(res, 413, { error: 'file too large' });
    const fd = await new Request('http://x/', { method: 'POST', headers: req.headers, body: Readable.toWeb(req), duplex: 'half' }).formData();
    const file = fd.get('media');
    const kind = String(fd.get('kind') || 'image');
    if (!file || typeof file === 'string') return send(res, 400, { error: 'missing "media" file field' });
    const active = providers.filter((p) => p.on() && p.kinds.includes(kind));
    if (!active.length) return send(res, 501, { error: `no detection provider configured for ${kind}` });
    const results = await Promise.all(active.map(async (p) => {
      try {
        const r = await p.call(file, kind);
        const j = await r.json().catch(() => null);
        const ai = probOf(j);
        if (!r.ok || ai === undefined) return { id: p.id, ok: false, error: `upstream ${r.status}` };
        return { id: p.id, ok: true, ai_probability: Math.min(1, Math.max(0, ai)) };
      } catch (e) { return { id: p.id, ok: false, error: String(e.message || e) }; }
    }));
    const ok = results.filter((r) => r.ok);
    if (!ok.length) return send(res, 502, { error: 'all providers failed', providers: results });
    send(res, 200, { ai_probability: ok.reduce((a, b) => a + b.ai_probability, 0) / ok.length, providers: results });
  } catch (e) { send(res, 500, { error: String(e.message || e) }); }
});
server.listen(PORT, () => console.log(`[veritasai-proxy] listening on :${PORT} — providers: ${providers.filter((p) => p.on()).map((p) => p.id).join(', ') || 'none configured'}`));
