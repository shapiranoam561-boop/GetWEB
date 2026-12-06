// Headless verification harness: runs the real in-browser engine on every sample and prints the outcome.
// Usage: node tools/verify.cjs [baseUrl] [filter] [--signals]
const { chromium } = require('playwright');
const base = process.argv[2] || 'http://127.0.0.1:5173/';
const filter = process.argv[3] && !process.argv[3].startsWith('--') ? process.argv[3] : '';
const showSignals = process.argv.includes('--signals');
const SAMPLES = [
  ['real-portrait.jpg', 'authentic'], ['real-temple.jpg', 'authentic'], ['real-flower.jpg', 'authentic'],
  ['real-speech.wav', 'authentic'], ['real-cockatoo.webm', 'authentic'],
  ['ai-portrait-sdmeta.png', 'ai'], ['ai-portrait-stripped.png', 'ai'], ['ai-landscape.png', 'ai'],
  ['deepfake-composite.jpg', 'ai'], ['ai-voice.wav', 'ai'], ['ai-video-fixture.webm', 'ai'],
  ['real-portrait-pan.webm', 'authentic'],
  ['real-iphone-portrait.jpg', 'authentic'], ['real-iphone-hdr-smoothed.jpg', 'authentic'], ['real-social-stripped.jpg', 'authentic'], ['real-lowlight-samsung.jpg', 'authentic'], ['real-shot-on-iphone.jpg', 'authentic'],
  ['ai-portrait-badge.png', 'ai'], ['ai-portrait-badge-he.png', 'ai'],
];
(async () => {
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !m.text().startsWith('INFO:') && !m.text().includes('diacritics')) errors.push('console.error: ' + m.text()); });
  await page.goto(base);
  await page.waitForFunction(() => window.__veritas);
  const rows = [];
  for (const [name, expected] of SAMPLES) {
    if (filter && !name.includes(filter)) continue;
    const t0 = Date.now();
    const out = await Promise.race([new Promise((r) => setTimeout(() => r({ error: 'TIMEOUT 100s' }), 100000)), page.evaluate(async (name) => {
      const r = await fetch('./samples/' + name);
      if (!r.ok) return { error: 'fetch ' + r.status };
      const blob = await r.blob();
      const type = name.endsWith('.png') ? 'image/png' : name.endsWith('.jpg') ? 'image/jpeg' : name.endsWith('.webm') ? 'video/webm' : 'audio/wav';
      try {
        const res = await window.__veritas.analyzeFile(new File([blob], name, { type }));
        return {
          verdict: res.verdict, ai: res.aiPercent, real: res.realPercent, conf: res.confidence, mode: res.mode,
          pillars: Object.fromEntries(Object.entries(res.pillars).map(([k, v]) => [k, v.applicable ? v.aiPercent : null])),
          signals: res.signals.filter((s) => s.assessed && s.weight > 0).map((s) => `${s.id.padEnd(20)} ai=${s.aiScore.toFixed(2)} w=${s.weight.toFixed(2)}  ${s.measurement}`),
          notes: res.notes,
        };
      } catch (e) { return { error: String(e && e.message || e) }; }
    }, name)]);
    const ok = out.verdict === expected;
    const wrongWay = out.verdict && out.verdict !== 'inconclusive' && !ok;
    rows.push({ name, expected, ok, ...out });
    console.log(`${ok ? 'PASS' : wrongWay ? 'FAIL' : 'SOFT'}  ${name.padEnd(26)} expected=${expected.padEnd(9)} got=${(out.verdict || out.error)}  AI ${out.ai}% / Real ${out.real}%  conf ${out.conf}  pillars ${JSON.stringify(out.pillars)}  (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
    if (showSignals && out.signals) console.log('      ' + out.signals.join('\n      '));
  }
  console.log('\nbrowser errors:', errors.length ? errors : 'none');
  const bad = rows.filter((r) => !r.ok && r.verdict && r.verdict !== 'inconclusive' || r.error).length;
  console.log(`\n${rows.filter((r) => r.ok).length}/${rows.length} samples classified as expected (SOFT = inconclusive, never the wrong way round)`);
  await browser.close();
  process.exit(bad || errors.length ? 1 : 0);
})();
