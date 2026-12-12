// End-to-end UI checks on the production build. Usage: node tools/ui-test.cjs <outDir> [baseUrl]
// Flow under test: stage media (sample / upload) -> press the primary "Run Forensic Scan" trigger
// -> scan overlay + stage list -> verdict panel with one of exactly three verdicts, a confidence level,
// the limits on the result, and three separate lists: AI signals found / no AI signals / unable to verify.
const { chromium } = require('playwright');
const path = require('path');
const os = require('os');
const fs = require('fs');
const { execFileSync } = require('child_process');
const out = process.argv[2] || '.';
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

  // 0 action bar idle state
  ok('run-scan disabled with nothing staged', await p.$eval('[data-testid=run-scan]', (e) => e.disabled));
  ok('ready panel shown', !!(await p.$('[data-testid=ready]')));

  const read = async () => ({
    v: await p.$eval('[data-testid=verdict-badge]', (e) => e.dataset.verdict),
    ai: +(await p.$eval('[data-testid=pct-ai]', (e) => e.dataset.value)),
    re: +(await p.$eval('[data-testid=pct-real]', (e) => e.dataset.value)),
    found: await p.$$eval('[data-testid=signs-found] [data-sign]', (els) => els.map((e) => e.dataset.sign)),
    conf: await p.$eval('[data-testid=confidence]', (e) => e.dataset.level),
    limits: await p.$$eval('[data-testid=limits] [data-limit]', (els) => els.map((e) => e.dataset.limit)),
  });
  const VERDICTS = ['ai', 'authentic', 'inconclusive'];
  let sawOverlay = false, sawPanel = false;
  const run = async () => {
    await p.click('[data-testid=run-scan]');
    sawOverlay = !!(await p.waitForSelector('[data-testid=scan-overlay]', { timeout: 5000 }).catch(() => null)) || sawOverlay;
    sawPanel = !!(await p.$('[data-testid=scan-panel]')) || sawPanel;
    await p.waitForSelector('[data-testid=verdict]', { timeout: 90000 });
    await p.waitForTimeout(400);
    return read();
  };
  const scan = async (sel) => {
    await p.selectOption('[data-testid=sample-select]', sel);
    await p.waitForSelector('[data-testid=stage-media]');
    return run();
  };

  // 1 genuine diffusion image (SD v1, PNG)
  await p.selectOption('[data-testid=sample-select]', 'ai-sd1-diffusion');
  await p.waitForSelector('[data-testid=stage-media]');
  ok('staging does not auto-run', !(await p.$('[data-testid=verdict]')) && !(await p.$eval('[data-testid=run-scan]', (e) => e.disabled)));
  const label = await p.textContent('[data-testid=run-scan]');
  ok('trigger shows action + mode + target kind', /Run Forensic Scan/.test(label) && /Balanced/.test(label) && /Image/.test(label), JSON.stringify(label));
  let r = await run();
  ok('scan overlay animated during scan', sawOverlay);
  ok('stage list shown during scan', sawPanel);
  ok('SD v1 image -> AI', r.v === 'ai', JSON.stringify(r));
  ok('% sums to 100', Math.abs(r.ai + r.re - 100) < 0.051);
  ok('AI signs list names the lattice fingerprint', r.found.includes('gen.grid'), r.found.join(','));
  ok('verdict reads "Likely AI-generated"', (await p.textContent('[data-testid=verdict-badge]')).includes('Likely AI-generated'));
  ok('confidence level shown', ['low', 'moderate', 'high'].includes(r.conf), r.conf);
  ok('limitations disclaimer always visible', await p.isVisible('[data-testid=disclaimer]'));
  ok('three evidence states rendered separately', !!(await p.$('[data-testid^=signs-found]')) && !!(await p.$('[data-testid^=signs-clear]')) && !!(await p.$('[data-testid=signs-unverified], [data-testid=signs-unverified-empty]')));
  ok('evidence breakdown lists 6 groups', (await p.$$('[data-testid=breakdown] [data-group]')).length === 6);
  await p.click('[data-testid=chip-meta]');
  await p.waitForTimeout(150);
  const metaIds = await p.$$eval('[data-testid=signs] [data-sign]', (els) => els.map((e) => e.dataset.sign));
  const metaUnv = await p.$$eval('[data-testid=signs-unverified] [data-unverified]', (els) => els.map((e) => e.dataset.unverified));
  ok('#Metadata chip filters the sign list', metaIds.length + metaUnv.length > 0 && metaIds.every((x) => /^(meta|watermark)\./.test(x)), [...metaIds, ...metaUnv].join(','));
  await p.click('[data-testid=chip-signatures]');
  await p.waitForTimeout(150);
  const sigIds = await p.$$eval('[data-testid=signs-found] [data-sign]', (els) => els.map((e) => e.dataset.sign));
  ok('#AI Signatures chip shows the lattice sign', sigIds.includes('gen.grid'), sigIds.join(','));
  await p.click('[data-testid=chip-all]');
  await p.screenshot({ path: `${out}/10-ai-image.png` });

  // 2 real smartphone photo
  r = await scan('real-iphone-portrait');
  ok('real iPhone photo -> Likely real', r.v === 'authentic', JSON.stringify(r));
  ok('no AI signs on the real photo', r.found.length === 0, r.found.join(','));
  ok('clear checks listed', (await p.$$('[data-testid=signs-clear] [data-sign]')).length > 0);

  // 3 sensitivity switch re-fuses the current result without re-running
  await p.click('[data-testid=sens-strict]');
  await p.waitForTimeout(300);
  const rs = await read();
  ok('strict mode keeps real photo Likely real', rs.v === 'authentic', JSON.stringify(rs));
  await p.click('[data-testid=sens-balanced]');

  // 4 AI video
  r = await scan('ai-video-fixture');
  // The synthetic video fixture's evidence is weak (low confidence): it must not be forced into a verdict.
  ok('weak-evidence video -> Inconclusive, never "real"', r.v === 'inconclusive', JSON.stringify(r));
  ok('inconclusive explains which way it leans', /leans|balanced/.test(await p.textContent('[data-testid=verdict-why]')));
  ok('video scrubber present', !!(await p.$('[data-testid=scrubber]')));
  await p.fill('[data-testid=scrubber] input[type=range]', '5');
  await p.waitForTimeout(600);
  const tv = await p.$eval('video[data-testid=video-el]', (v) => v.currentTime);
  ok('scrubber seeks video', tv > 0.2, 'currentTime=' + tv.toFixed(2));
  await p.screenshot({ path: `${out}/11-ai-video.png` });

  // 5 real video, audio
  r = await scan('real-cockatoo');
  ok('real video -> not called AI', r.v !== 'ai', JSON.stringify(r));
  ok('every verdict is one of the three', VERDICTS.includes(r.v));
  r = await scan('ai-voice');
  ok('AI voice -> AI', r.v === 'ai', JSON.stringify(r));
  ok('spectrogram shown', !!(await p.$('[data-testid=spectrogram]')));

  // 6 upload through the file input
  await p.setInputFiles('[data-testid=file-input]', path.resolve('public/samples/real-flower.jpg'));
  await p.waitForSelector('[data-testid=stage-media]');
  r = await run();
  ok('uploaded real JPG -> not called AI', r.v !== 'ai', JSON.stringify(r));

  // 6b quality gates: too-low resolution must be Inconclusive with the reason
  let ff = true; const lowres = path.join(tmp, 'tiny.png');
  try { execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', path.resolve('public/samples/ai-sd1-diffusion.png'), '-vf', 'scale=120:120', lowres]); } catch { ff = false; }
  if (ff) {
    await p.setInputFiles('[data-testid=file-input]', lowres);
    await p.waitForSelector('[data-testid=stage-media]');
    r = await run();
    ok('120px AI image -> Inconclusive (low-res), not a guess', r.v === 'inconclusive' && r.limits.includes('low-res'), JSON.stringify(r));
  } else console.log('SKIP  low-res gate (ffmpeg not available)');

  // 7 clear / reset
  await p.click('[data-testid=clear-btn]');
  await p.waitForTimeout(200);
  ok('clear returns to dropzone and disables run', !!(await p.$('[data-testid=dropzone]')) && (await p.$eval('[data-testid=run-scan]', (e) => e.disabled)));

  // 8 bad input
  const bad = path.join(tmp, 'bad.txt'); fs.writeFileSync(bad, 'hello');
  await p.setInputFiles('[data-testid=file-input]', bad);
  ok('unsupported file -> error', !!(await p.waitForSelector('[data-testid=error]', { timeout: 5000 }).catch(() => null)));
  ok('unsupported-file message is human-readable', /not a supported file/.test(await p.textContent('[data-testid=error]')), await p.textContent('[data-testid=error]'));
  const empty = path.join(tmp, 'empty.mp4'); fs.writeFileSync(empty, '');
  await p.setInputFiles('[data-testid=file-input]', empty);
  await p.waitForTimeout(200);
  ok('empty file -> clear message', /empty \(0 bytes\)/.test(await p.textContent('[data-testid=error]')));
  const cor = path.join(tmp, 'corrupt.png'); fs.writeFileSync(cor, Buffer.from('89504e470d0a1a0a0000', 'hex'));
  await p.setInputFiles('[data-testid=file-input]', cor);
  await p.waitForSelector('[data-testid=stage]');
  await p.click('[data-testid=run-scan]');
  await p.waitForSelector('[data-testid=verdict], [data-testid=error]', { timeout: 15000 }).catch(() => null);
  r = await read().catch(() => ({}));
  ok('corrupt image -> Inconclusive "could not decode", scan not stuck', r.v === 'inconclusive' && r.limits.includes('decode-failed') && !(await p.$('[data-testid=scan-panel]')), JSON.stringify(r));
  ok('undecodable file shows no score', !!(await p.$('[data-testid=no-score]')));

  // 8b settings: URL validation + Escape closes
  await p.click('[data-testid=settings-btn]');
  await p.waitForSelector('[data-testid=settings]');
  await p.fill('[data-testid=proxy-url]', 'not a url');
  await p.click('[data-testid=settings-save]');
  ok('settings rejects an invalid URL', !!(await p.$('[data-testid=url-error]')));
  await p.fill('[data-testid=proxy-url]', '');
  await p.keyboard.press('Escape');
  await p.waitForTimeout(150);
  ok('Escape closes settings', !(await p.$('[data-testid=settings]')));

  // 9 Hebrew / RTL
  await p.click('[data-testid=lang-toggle]');
  await p.waitForTimeout(200);
  ok('RTL enabled', (await p.evaluate(() => document.documentElement.dir)) === 'rtl');
  await p.selectOption('[data-testid=sample-select]', 'ai-portrait-sdmeta');
  await p.waitForSelector('[data-testid=stage-media]');
  ok('Hebrew trigger reads "בדיקה מעמיקה"', (await p.textContent('[data-testid=run-scan]')).includes('בדיקה מעמיקה'));
  r = await run();
  ok('Hebrew AI verdict', r.v === 'ai' && (await p.textContent('#verdict-title')).includes('AI'), JSON.stringify(r));
  await p.screenshot({ path: `${out}/12-hebrew.png` });
  await p.click('[data-testid=history-toggle] summary').catch(() => {});
  const hist = await p.$$('[data-testid=history] tbody tr');
  ok('history has all scans', hist.length >= 8, String(hist.length));
  await p.click('[data-testid=lang-toggle]');

  // 10 mobile
  await p.setViewportSize({ width: 390, height: 844 });
  await p.waitForTimeout(300);
  ok('no horizontal overflow @390px', !(await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2)));
  const bar = await p.$eval('[data-testid=run-scan]', (e) => { const r = e.getBoundingClientRect(); return r.right <= window.innerWidth + 1 && r.bottom <= window.innerHeight + 1 && r.width > 100; });
  ok('run trigger fully visible on mobile', bar);
  ok('sensitivity switch reachable on mobile', await p.isVisible('[data-testid=sensitivity-mobile]'));
  const order = await p.evaluate(() => { const v = document.querySelector('[data-testid=verdict]'), e = document.querySelector('[data-testid=evidence], [data-testid=video-el], [data-testid=media-el]'); return v && e ? v.getBoundingClientRect().top < e.getBoundingClientRect().top : null; });
  ok('verdict comes before the media on mobile', order === true, String(order));
  await p.screenshot({ path: `${out}/13-mobile.png` });

  ok('no console/page errors', errs.length === 0, JSON.stringify(errs));
  console.log(`\n${results.filter(Boolean).length}/${results.length} UI checks passed`);
  await b.close();
  process.exit(results.every(Boolean) ? 0 : 1);
})();
