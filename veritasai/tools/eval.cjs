// Calibration / regression harness over tools/eval/corpus (genuine generator outputs vs real photos).
// Usage: node tools/eval.cjs [baseUrl] [filter] [--signals] [--json out.json] [--strict]
// Expected label comes from the filename prefix: ai-* => ai, real-* => authentic.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const args = process.argv.slice(2);
const base = args[0] && !args[0].startsWith('--') ? args[0] : 'http://127.0.0.1:4173/';
const filter = args[1] && !args[1].startsWith('--') ? args[1] : '';
const showSignals = args.includes('--signals');
const strict = args.includes('--strict');
const jsonOut = args.includes('--json') ? args[args.indexOf('--json') + 1] : null;
const dir = path.join(__dirname, 'eval', 'corpus');
const files = fs.readdirSync(dir).filter((f) => /\.(png|jpe?g|webp)$/i.test(f) && (!filter || f.includes(filter))).sort();

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !m.text().startsWith('INFO:') && !m.text().includes('diacritics')) errors.push('console.error: ' + m.text()); });
  await page.goto(base);
  await page.waitForFunction(() => window.__veritas);
  const rows = [];
  for (const name of files) {
    const expected = name.startsWith('ai-') ? 'ai' : 'authentic';
    const b64 = fs.readFileSync(path.join(dir, name)).toString('base64');
    const type = /\.png$/i.test(name) ? 'image/png' : /\.webp$/i.test(name) ? 'image/webp' : 'image/jpeg';
    const out = await page.evaluate(async ({ name, b64, type, strict }) => {
      const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      try {
        const r = await window.__veritas.analyzeFile(new File([bin], name, { type }), { sensitivity: strict ? 'strict' : 'balanced' });
        return {
          verdict: r.verdict, ai: r.aiPercent, conf: r.confidence, rule: r.rule, fam: r.strongFamilies,
          signals: r.signals.filter((s) => s.assessed && s.weight > 0).map((s) => ({ id: s.id, ai: +s.aiScore.toFixed(2), w: +s.weight.toFixed(2), m: s.measurement })),
        };
      } catch (e) { return { error: String((e && e.message) || e) }; }
    }, { name, b64, type, strict });
    const ok = out.verdict === expected;
    const tag = ok ? 'PASS' : out.verdict === 'inconclusive' ? 'SOFT' : 'FAIL';
    rows.push({ name, expected, tag, ...out });
    console.log(`${tag}  ${name.padEnd(34)} ${String(out.verdict || out.error).padEnd(12)} AI ${String(out.ai).padStart(5)}%  ${out.rule || ''} [${(out.fam || []).join(',')}]`);
    if (showSignals && out.signals) for (const s of out.signals) console.log(`        ${s.id.padEnd(22)} ai=${s.ai.toFixed(2)} w=${s.w.toFixed(2)}  ${s.m}`);
  }
  const grp = (pfx) => rows.filter((r) => r.expected === pfx);
  const acc = (rs) => `${rs.filter((r) => r.tag === 'PASS').length}/${rs.length} pass, ${rs.filter((r) => r.tag === 'SOFT').length} inconclusive, ${rs.filter((r) => r.tag === 'FAIL').length} wrong`;
  console.log(`\nAI images:   ${acc(grp('ai'))}`);
  console.log(`Real images: ${acc(grp('authentic'))}`);
  console.log('browser errors:', errors.length ? errors : 'none');
  if (jsonOut) fs.writeFileSync(jsonOut, JSON.stringify(rows, null, 1));
  await browser.close();
})();
