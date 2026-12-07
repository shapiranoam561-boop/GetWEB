// Verifies the pluggable API layer end-to-end: mock detector -> server/proxy.mjs -> browser (hybrid mode).
const http = require('http');
const { spawn } = require('child_process');
const { chromium } = require('playwright');
const base = process.argv[2] || 'http://127.0.0.1:4173/';

const upstream = http.createServer((req, res) => {
  req.resume();
  req.on('end', () => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify({ ai_probability: 0.93 })); });
});

(async () => {
  await new Promise((r) => upstream.listen(9911, '127.0.0.1', r));
  const proxy = spawn('node', ['server/proxy.mjs'], { env: { ...process.env, PORT: '8787', CUSTOM_UPSTREAM_URL: 'http://127.0.0.1:9911/detect' }, stdio: 'inherit' });
  await new Promise((r) => setTimeout(r, 1200));
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1360, height: 900 } })).newPage();
  await p.goto(base);
  await p.evaluate(() => localStorage.setItem('veritas.runtime', JSON.stringify({ proxyUrl: 'http://127.0.0.1:8787' })));
  await p.reload();
  await p.waitForSelector('[data-testid=dropzone]');
  const badge = await p.textContent('[data-testid=mode-badge]');
  console.log('header badge:', badge);
  // real photo: heuristics say ~37% AI, the mock detector says 93% -> hybrid must move toward the API
  await p.selectOption('[data-testid=sample-select]', 'real-portrait');
  await p.click('[data-testid=run-scan]');
  await p.waitForSelector('[data-testid=verdict]', { timeout: 60000 });
  await p.waitForTimeout(500);
  const ai = +(await p.$eval('[data-testid=pct-ai]', (e) => e.dataset.value));
  const prov = await p.textContent('text=VeritasAI proxy').catch(() => null);
  const hasProv = await p.$('text=p(AI) 93%').then(async (h) => h || (await p.click('[data-testid=technical] summary'), p.$('text=p(AI) 93%')));
  console.log('hybrid AI% =', ai, '| provider row:', !!hasProv);
  await p.screenshot({ path: process.argv[3] || '/tmp/proxy.png' });
  // failure path: kill upstream -> proxy 502 -> UI must degrade to local result with a note
  await new Promise((r) => upstream.close(r));
  await p.selectOption('[data-testid=sample-select]', 'real-temple');
  await p.click('[data-testid=run-scan]');
  await p.waitForSelector('[data-testid=verdict]', { timeout: 60000 });
  await p.waitForTimeout(500);
  const ai2 = +(await p.$eval('[data-testid=pct-ai]', (e) => e.dataset.value));
  const note = await p.$('text=detection APIs failed');
  console.log('API-down fallback AI% =', ai2, '| failure note shown:', !!note);
  const okAll = /Live API/.test(badge) && ai > 60 && !!hasProv && ai2 < 50 && !!note;
  console.log(okAll ? 'PROXY/HYBRID TEST PASSED' : 'PROXY/HYBRID TEST FAILED');
  await b.close(); proxy.kill();
  process.exit(okAll ? 0 : 1);
})();
