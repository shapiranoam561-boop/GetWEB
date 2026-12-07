/**
 * Higgsfield bridge for the VeritasAI proxy. Keeps the Higgsfield credentials server-side and gives the browser a small,
 * stable contract regardless of how the upstream API names things:
 *
 *   GET  /higgsfield/status            → { configured, mock, models }
 *   POST /higgsfield/generate          { prompt, model?, aspect_ratio?, kind? } → { id }
 *   GET  /higgsfield/jobs/:id          → { id, status: queued|running|completed|failed, url?, mime?, error? }
 *   GET  /higgsfield/asset?url=…       → streams the finished asset (same-origin for the scanner; only upstream hosts)
 *
 * Environment (.env.server):
 *   HIGGSFIELD_API_KEY, HIGGSFIELD_API_SECRET   credentials from your Higgsfield account
 *   HIGGSFIELD_BASE_URL     upstream API root            (default https://platform.higgsfield.ai)
 *   HIGGSFIELD_SUBMIT_PATH  submit path, {model} allowed (default /{model})
 *   HIGGSFIELD_STATUS_PATH  poll path, {id} allowed      (default /requests/{id}/status)
 *   HIGGSFIELD_AUTH_HEADER  header name                  (default Authorization)
 *   HIGGSFIELD_AUTH_FORMAT  header value, {key}/{secret} (default "Key {key}:{secret}")
 *   HIGGSFIELD_MODEL        default model id             (default higgsfield-ai/soul/standard)
 *   HIGGSFIELD_MOCK=1       answer from a local fixture (for demos and tests; no credits spent)
 *
 * The upstream request/response field names could not be verified from this build environment, so parsing is tolerant:
 * the job id is read from request_id | id | job_id, the state from status | state, and the first media URL found anywhere
 * in the completed payload is returned. Adjust the env paths above if your account's API differs.
 */
const env = process.env;
const mock = () => env.HIGGSFIELD_MOCK === '1';
const configured = () => mock() || !!(env.HIGGSFIELD_API_KEY && env.HIGGSFIELD_API_SECRET);
const BASE = () => (env.HIGGSFIELD_BASE_URL || 'https://platform.higgsfield.ai').replace(/\/$/, '');
const MODEL = () => env.HIGGSFIELD_MODEL || 'higgsfield-ai/soul/standard';
const auth = () => ({ [env.HIGGSFIELD_AUTH_HEADER || 'Authorization']: (env.HIGGSFIELD_AUTH_FORMAT || 'Key {key}:{secret}').replace('{key}', env.HIGGSFIELD_API_KEY || '').replace('{secret}', env.HIGGSFIELD_API_SECRET || '') });

const STATE = (s) => {
  const v = String(s || '').toLowerCase();
  if (/(complete|succeed|success|done|finished)/.test(v)) return 'completed';
  if (/(fail|error|nsfw|cancel|reject)/.test(v)) return 'failed';
  if (/(queue|pending|wait|created)/.test(v)) return 'queued';
  return 'running';
};
const MEDIA_RX = /^https?:\/\/[^\s"']+\.(png|jpe?g|webp|mp4|webm|mov)(\?[^\s"']*)?$/i;
function firstMedia(o, depth = 0) {
  if (!o || depth > 6) return undefined;
  if (typeof o === 'string') return MEDIA_RX.test(o) ? o : undefined;
  if (Array.isArray(o)) { for (const x of o) { const u = firstMedia(x, depth + 1); if (u) return u; } return undefined; }
  if (typeof o === 'object') {
    for (const k of ['url', 'image_url', 'video_url', 'raw', 'min']) if (typeof o[k] === 'string' && /^https?:/.test(o[k])) return o[k];
    for (const v of Object.values(o)) { const u = firstMedia(v, depth + 1); if (u) return u; }
  }
  return undefined;
}

const jobs = new Map(); // mock jobs
const allowedAssetHosts = new Set();

export async function handleHiggsfield(req, res, send) {
  const url = new URL(req.url, 'http://x');
  if (!url.pathname.startsWith('/higgsfield/')) return false;
  if (url.pathname === '/higgsfield/status') {
    send(res, 200, { configured: configured(), mock: mock(), models: [MODEL()] });
    return true;
  }
  if (!configured()) { send(res, 501, { error: 'Higgsfield is not configured on the proxy (HIGGSFIELD_API_KEY / HIGGSFIELD_API_SECRET).' }); return true; }

  if (req.method === 'POST' && url.pathname === '/higgsfield/generate') {
    let body = '';
    for await (const c of req) { body += c; if (body.length > 64 * 1024) { send(res, 413, { error: 'prompt too large' }); return true; } }
    let j; try { j = JSON.parse(body || '{}'); } catch { send(res, 400, { error: 'invalid JSON' }); return true; }
    const prompt = String(j.prompt || '').trim();
    if (!prompt) { send(res, 400, { error: 'prompt is required' }); return true; }
    if (mock()) {
      const id = `mock-${Date.now().toString(36)}`;
      jobs.set(id, { t0: Date.now(), kind: j.kind === 'video' ? 'video' : 'image' });
      send(res, 200, { id });
      return true;
    }
    const model = String(j.model || MODEL());
    const path = (env.HIGGSFIELD_SUBMIT_PATH || '/{model}').replace('{model}', model);
    try {
      const r = await fetch(BASE() + path, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...auth() },
        body: JSON.stringify({ prompt, aspect_ratio: j.aspect_ratio || '1:1', ...(j.params && typeof j.params === 'object' ? j.params : {}) }),
      });
      const out = await r.json().catch(() => null);
      const id = out && (out.request_id || out.id || out.job_id || out.jobs?.[0]?.id);
      if (!r.ok || !id) { send(res, 502, { error: `upstream ${r.status}`, detail: out }); return true; }
      send(res, 200, { id: String(id) });
    } catch (e) { send(res, 502, { error: String(e.message || e) }); }
    return true;
  }

  const m = url.pathname.match(/^\/higgsfield\/jobs\/([\w.-]+)$/);
  if (req.method === 'GET' && m) {
    const id = m[1];
    if (mock()) {
      const job = jobs.get(id);
      if (!job) { send(res, 404, { error: 'unknown job' }); return true; }
      const done = Date.now() - job.t0 > 1500;
      send(res, 200, done
        ? { id, status: 'completed', url: env.HIGGSFIELD_MOCK_ASSET || 'app:samples/ai-sd1-diffusion.png', mime: 'image/png' }
        : { id, status: Date.now() - job.t0 > 400 ? 'running' : 'queued' });
      return true;
    }
    try {
      const r = await fetch(BASE() + (env.HIGGSFIELD_STATUS_PATH || '/requests/{id}/status').replace('{id}', encodeURIComponent(id)), { headers: { Accept: 'application/json', ...auth() } });
      const out = await r.json().catch(() => null);
      if (!r.ok || !out) { send(res, 502, { error: `upstream ${r.status}` }); return true; }
      const status = STATE(out.status ?? out.state ?? out.jobs?.[0]?.status);
      const media = status === 'completed' ? firstMedia(out) : undefined;
      if (media) allowedAssetHosts.add(new URL(media).host);
      send(res, 200, { id, status, url: media && `/higgsfield/asset?url=${encodeURIComponent(media)}`, error: status === 'failed' ? String(out.error || out.message || 'generation failed') : undefined });
    } catch (e) { send(res, 502, { error: String(e.message || e) }); }
    return true;
  }

  if (req.method === 'GET' && url.pathname === '/higgsfield/asset') {
    const target = url.searchParams.get('url') || '';
    let host = '';
    try { host = new URL(target).host; } catch { /* invalid */ }
    // only hosts that a completed job pointed to: the proxy must not become an open relay
    if (!allowedAssetHosts.has(host)) { send(res, 403, { error: 'asset host not allowed' }); return true; }
    const r = await fetch(target);
    res.writeHead(r.status, { 'Content-Type': r.headers.get('content-type') || 'application/octet-stream', 'Access-Control-Allow-Origin': env.ALLOW_ORIGIN || '*' });
    res.end(Buffer.from(await r.arrayBuffer()));
    return true;
  }
  send(res, 404, { error: 'not found' });
  return true;
}
