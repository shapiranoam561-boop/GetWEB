// Higgsfield Lab integration test against server/proxy.mjs in mock mode.
// 1) no proxy configured -> Lab shows "not configured" and Generate is disabled; library still works
// 2) proxy with HIGGSFIELD_MOCK=1 -> status configured -> Generate -> poll job -> fetch asset -> staged -> scan -> AI
const { spawn } = require('child_process');
const { chromium } = require('playwright');
const base = process.argv[2] || 'http://127.0.0.1:4173/';
const out = process.argv[3] || '.';
const results = [];
const ok = (n, c, d = '') => { results.push(!!c); console.log(`${c ? 'PASS' : 'FAIL'}  ${n} ${d}`); };

(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1360, height: 900 } })).newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(base);
  await p.evaluate(() => localStorage.removeItem('veritas.runtime'));
  await p.reload();
  await p.waitForSelector('[data-testid=dropzone]');

  // 1 unconfigured
  await p.click('[data-testid=hf-open]');
  await p.waitForSelector('[data-testid=hf-lab]');
  await p.waitForTimeout(500);
  ok('unconfigured: status says not configured', (await p.$eval('[data-testid=hf-status]', (e) => e.dataset.configured)) === 'false');
  ok('unconfigured: generate disabled', await p.$eval('[data-testid=hf-generate]', (e) => e.disabled));
  await p.click('[data-testid=hf-preset-hands]');
  ok('preset fills prompt', /hand/i.test(await p.inputValue('[data-testid=hf-prompt]')));
  await p.click('[data-testid=lib-ai-stylegan2-face]');
  await p.waitForSelector('[data-testid=stage-media]');
  ok('library card stages media and closes Lab', !(await p.$('[data-testid=hf-lab]')));

  // 2 mock-configured proxy
  const proxy = spawn('node', ['server/proxy.mjs'], { env: { ...process.env, PORT: '8788', HIGGSFIELD_MOCK: '1' }, stdio: 'inherit' });
  await new Promise((r) => setTimeout(r, 1200));
  await p.evaluate(() => localStorage.setItem('veritas.runtime', JSON.stringify({ proxyUrl: 'http://127.0.0.1:8788' })));
  await p.reload();
  await p.waitForSelector('[data-testid=dropzone]');
  await p.click('[data-testid=hf-open]');
  await p.waitForFunction(() => document.querySelector('[data-testid=hf-status]')?.getAttribute('data-configured') === 'true', null, { timeout: 5000 }).catch(() => {});
  ok('mock: status configured', (await p.$eval('[data-testid=hf-status]', (e) => e.dataset.configured)) === 'true');
  await p.click('[data-testid=hf-preset-portrait]');
  await p.click('[data-testid=hf-generate]');
  ok('mock: generating state shown', /Generating|מייצר|…/.test(await p.textContent('[data-testid=hf-generate]')));
  await p.screenshot({ path: `${out}/20-lab-generating.png` });
  const staged = await p.waitForSelector('[data-testid=stage-media]', { timeout: 20000 }).catch(() => null);
  ok('mock: generated asset staged in inspector', !!staged);
  ok('mock: Lab closed after asset', !(await p.$('[data-testid=hf-lab]')));
  await p.click('[data-testid=run-scan]');
  await p.waitForSelector('[data-testid=verdict]', { timeout: 60000 });
  await p.waitForTimeout(400);
  const v = await p.$eval('[data-testid=verdict-badge]', (e) => e.dataset.verdict);
  const ai = +(await p.$eval('[data-testid=pct-ai]', (e) => e.dataset.value));
  ok('mock: generated asset scans as AI', v === 'ai', `${v} ${ai}%`);
  await p.screenshot({ path: `${out}/21-lab-result.png` });

  ok('no page errors', errs.length === 0, JSON.stringify(errs));
  console.log(`\n${results.filter(Boolean).length}/${results.length} Higgsfield checks passed`);
  await b.close(); proxy.kill();
  process.exit(results.every(Boolean) ? 0 : 1);
})();
