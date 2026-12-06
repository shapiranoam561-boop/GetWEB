// UI smoke + screenshot script. Usage: node tools/shots.cjs <outDir> [baseUrl]
const { chromium } = require('playwright');
const out = process.argv[2]; const base = process.argv[3] || 'http://127.0.0.1:4173/';
(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1360, height: 900 }, deviceScaleFactor: 1 });
  const p = await ctx.newPage(); const errs = [];
  p.on('pageerror', (e) => errs.push('pageerror ' + e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !m.text().startsWith('INFO:')) errs.push('console ' + m.text()); });
  await p.goto(base); await p.waitForSelector('[data-testid=dropzone]');
  await p.waitForTimeout(800);
  await p.screenshot({ path: `${out}/01-landing.png` });
  const run = async (id, shot, full) => {
    await p.selectOption("[data-testid=sample-select]", id);
    await p.waitForSelector('[data-testid=result]', { timeout: 60000 });
    await p.waitForTimeout(900);
    const v = await p.$eval('[data-testid=verdict-badge]', (e) => e.dataset.verdict);
    const ai = await p.$eval('[data-testid=pct-ai]', (e) => e.textContent); const re = await p.$eval('[data-testid=pct-real]', (e) => e.textContent);
    console.log(id, v, ai, re);
    await p.screenshot({ path: `${out}/${shot}.png`, fullPage: !!full });
    await p.click('text=New scan').catch(() => {});
  };
  await run('ai-portrait-sdmeta', '02-ai-portrait', true);
  await run('real-portrait', '03-real-portrait', true);
  console.log('errors', errs);
  await b.close();
})();
