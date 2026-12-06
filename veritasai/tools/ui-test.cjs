// End-to-end UI checks on the production build. Usage: node tools/ui-test.cjs <outDir> [baseUrl]
const { chromium } = require('playwright');
const path = require('path');
const os = require('os');
const fs = require('fs');
const out = process.argv[2];
const base = process.argv[3] || 'http://127.0.0.1:4173/';
const results = [];
const ok = (n, c, d = '') => { results.push(!!c); console.log(`${c ? 'PASS' : 'FAIL'}  ${n} ${d}`); };

(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'veritas-ui-'));
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1360, height: 900 } });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push('pageerror ' + e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !m.text().startsWith('INFO:') && !m.text().includes('analysis failed') && !m.text().includes('diacritics')) errs.push('console ' + m.text()); });
  await p.goto(base);
  await p.waitForSelector('[data-testid=dropzone]');

  const scan = async (sel) => {
    await p.selectOption('[data-testid=sample-select]', sel);
    await p.waitForSelector('[data-testid=result]', { timeout: 90000 });
    await p.waitForTimeout(500);
    return {
      v: await p.$eval('[data-testid=verdict-badge]', (e) => e.dataset.verdict),
      ai: +(await p.$eval('[data-testid=pct-ai]', (e) => e.textContent)),
      re: +(await p.$eval('[data-testid=pct-real]', (e) => e.textContent)),
    };
  };
  const back = () => p.click('text=New scan');

  // 1 AI video
  let r = await scan('ai-video-fixture');
  ok('AI video verdict=ai', r.v === 'ai', JSON.stringify(r));
  ok('AI video % sums to 100', Math.abs(r.ai + r.re - 100) < 0.05);
  ok('video scrubber present', !!(await p.$('[data-testid=scrubber]')));
  const frames = await p.$$('[data-testid=scrubber] button');
  ok('filmstrip has frames', frames.length > 8, String(frames.length));
  await p.fill('[data-testid=scrubber] input[type=range]', '5');
  await p.waitForTimeout(600);
  const t = await p.$eval('video[data-testid=video-el]', (v) => v.currentTime);
  ok('scrubber seeks video', t > 0.2, 'currentTime=' + t.toFixed(2));
  const pil = await p.$$eval('[data-pillar]', (els) => els.map((e) => e.dataset.pillar + ':' + (e.dataset.na === 'true' ? 'NA' : 'ok')));
  ok('all 4 pillars active for AV video', pil.every((x) => x.endsWith('ok')), pil.join(','));
  ok('traces rendered', !!(await p.$('[data-testid=traces]')));
  await p.hover('video[data-testid=video-el]');
  await p.waitForTimeout(250);
  ok('loupe visible on hover', await p.$eval('[data-testid=loupe]', (e) => e.style.display !== 'none'));
  await p.screenshot({ path: `${out}/10-ai-video.png` });
  await back();

  // 2 real video (no face)
  r = await scan('real-cockatoo');
  ok('Real video verdict=authentic', r.v === 'authentic', JSON.stringify(r));
  ok('face pillar N/A when no face', (await p.$eval('[data-pillar=face]', (e) => e.dataset.na)) === 'true');
  await back();

  // 3 audio
  r = await scan('ai-voice');
  ok('AI voice verdict=ai', r.v === 'ai', JSON.stringify(r));
  ok('spectrogram shown', !!(await p.$('[data-testid=spectrogram]')));
  await p.screenshot({ path: `${out}/11-ai-voice.png` });
  await back();

  // 4 real file through the file input
  await p.setInputFiles('[data-testid=file-input]', path.resolve('public/samples/real-flower.jpg'));
  await p.waitForSelector('[data-testid=result]', { timeout: 60000 });
  await p.waitForTimeout(400);
  const v4 = await p.$eval('[data-testid=verdict-badge]', (e) => e.dataset.verdict);
  ok('uploaded real JPG -> authentic', v4 === 'authentic', v4);
  await back();

  // 5 unsupported file
  const bad = path.join(tmp, 'bad.txt');
  fs.writeFileSync(bad, 'hello');
  await p.setInputFiles('[data-testid=file-input]', bad);
  ok('unsupported file shows error', !!(await p.waitForSelector('[data-testid=error]', { timeout: 5000 }).catch(() => null)));

  // 6 corrupt image
  const cor = path.join(tmp, 'corrupt.png');
  fs.writeFileSync(cor, Buffer.from('89504e470d0a1a0a0000', 'hex'));
  await p.setInputFiles('[data-testid=file-input]', cor);
  await p.waitForTimeout(1500);
  ok('corrupt image -> error banner, no stuck progress', !!(await p.$('[data-testid=error]')) && !(await p.$('[data-testid=progress]')));

  // 7 Hebrew / RTL
  await p.click('[data-testid=lang-toggle]');
  await p.waitForTimeout(200);
  ok('RTL enabled', (await p.evaluate(() => document.documentElement.dir)) === 'rtl');
  r = await scan('deepfake-composite');
  console.log('composite', JSON.stringify(r));
  await p.screenshot({ path: `${out}/12-hebrew.png` });
  const hist = await p.$$('[data-testid=history] tbody tr');
  ok('history has all scans', hist.length >= 5, String(hist.length));
  await p.click('[data-testid=lang-toggle]');

  // 8 mobile
  await p.setViewportSize({ width: 390, height: 844 });
  await p.waitForTimeout(300);
  ok('no horizontal overflow @390px', !(await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2)));
  await p.screenshot({ path: `${out}/13-mobile.png` });

  ok('no console/page errors', errs.length === 0, JSON.stringify(errs));
  console.log(`\n${results.filter(Boolean).length}/${results.length} UI checks passed`);
  await b.close();
  process.exit(results.every(Boolean) ? 0 : 1);
})();
