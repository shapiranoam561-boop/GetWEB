import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActionBar } from './components/ActionBar';
import { Details, Notes, Providers } from './components/Details';
import { Evidence } from './components/Evidence';
import { Header } from './components/Header';
import { HiggsfieldLab } from './components/HiggsfieldLab';
import { History } from './components/History';
import { ReadyPanel, ScanPanel, VerdictPanel } from './components/Report';
import { Settings } from './components/Settings';
import { Signals } from './components/Signals';
import { MediaStage, type Staged } from './components/Stage';
import { Traces } from './components/Traces';
import { Dropzone } from './components/Upload';
import { PillarBars } from './components/Verdict';
import { Icon } from './components/ui';
import { LangContext, translate, type Lang } from './i18n';
import { ACCEPT, analyzeFile, InputError, refuse, validateFile } from './lib/engine';
import { configuredProviders } from './lib/providers';
import { mimeOf, type Sample } from './lib/samples';
import type { AnalysisResult, Sensitivity, Signal } from './lib/types';

/** Hard ceiling for one analysis (decoding + all checks + optional API). */
const ANALYSIS_TIMEOUT_S = 180;

export default function App() {
  const [lang, setLang] = useState<Lang>(() => (localStorage.getItem('veritas.lang') as Lang) || (navigator.language.startsWith('he') ? 'he' : 'en'));
  const [history, setHistory] = useState<AnalysisResult[]>([]);
  const [staged, setStaged] = useState<Staged | null>(null);
  const [current, setCurrent] = useState<AnalysisResult | null>(null);
  const [busy, setBusy] = useState<{ stage: string; pct: number } | null>(null);
  const [error, setError] = useState<{ title: string; msg: string } | null>(null);
  const [selected, setSelected] = useState<Signal | null>(null);
  const [settings, setSettings] = useState(false);
  const [lab, setLab] = useState(false);
  const [, bump] = useState(0);
  const running = useRef(false);
  const input = useRef<HTMLInputElement>(null);
  const [sens, setSens] = useState<Sensitivity>(() => (localStorage.getItem('veritas.sens') as Sensitivity) || 'balanced');

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'he' ? 'rtl' : 'ltr';
    localStorage.setItem('veritas.lang', lang);
  }, [lang]);
  const ctx = useMemo(() => ({ lang, setLang, t: (k: string, p?: Record<string, string | number>) => translate(lang, k, p) }), [lang]);
  const { t } = ctx;

  /** Load media into the inspector. Nothing is analysed until the user presses Run. */
  const stage = useCallback((file: File, sampleOf?: Staged['sampleOf']) => {
    let kind;
    try { kind = validateFile(file); } catch (e) {
      const code = e instanceof InputError ? e.code : 'unsupported';
      setError({ title: translate(lang, 'err.inputTitle'), msg: translate(lang, `err.${code}`, { x: e instanceof InputError ? e.detail : file.name }) });
      return;
    }
    setError(null); setCurrent(null); setSelected(null);
    setStaged((old) => { if (old) URL.revokeObjectURL(old.url); return { file, url: URL.createObjectURL(file), kind, sampleOf }; });
  }, [lang]);

  const run = useCallback(async () => {
    if (!staged || running.current) return;
    running.current = true; setError(null); setSelected(null); setCurrent(null);
    setBusy({ stage: 'stage.metadata', pct: 1 });
    try {
      // Watchdog: a stuck decoder or a hung API must never leave the user staring at a spinner.
      let timer: ReturnType<typeof setTimeout> | undefined;
      const watchdog = new Promise<never>((_, rej) => { timer = setTimeout(() => rej(new Error('watchdog')), ANALYSIS_TIMEOUT_S * 1000); });
      const res = await Promise.race([analyzeFile(staged.file, { sampleOf: staged.sampleOf, sensitivity: sens, progress: (s, pct) => setBusy({ stage: s, pct }) }), watchdog])
        .finally(() => clearTimeout(timer));
      setCurrent(res); setHistory((h) => [res, ...h]);
    } catch (e) {
      console.error('[VeritasAI] analysis failed', e);
      const msg = e instanceof InputError ? translate(lang, `err.${e.code}`, { x: e.detail })
        : (e as Error)?.message === 'watchdog' ? translate(lang, 'err.timeout', { x: ANALYSIS_TIMEOUT_S })
        : translate(lang, 'err.unexpected');
      setError({ title: translate(lang, e instanceof InputError ? 'err.inputTitle' : 'err.runTitle'), msg });
    } finally { running.current = false; setBusy(null); }
  }, [staged, sens, lang]);

  const onFiles = useCallback((files: File[]) => { if (files[0]) stage(files[0]); }, [stage]);

  const onSample = useCallback(async (s: Sample) => {
    try {
      const resp = await fetch(`${import.meta.env.BASE_URL}samples/${s.file}`);
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      stage(new File([await resp.blob()], s.file, { type: mimeOf(s.file) }), { label: s.title[lang], expected: s.expected });
      setLab(false);
    } catch (e) { setError({ title: translate(lang, 'err.inputTitle'), msg: translate(lang, 'err.sample', { x: (e as Error).message }) }); }
  }, [stage, lang]);

  const clear = () => { setStaged((old) => { if (old) URL.revokeObjectURL(old.url); return null; }); setCurrent(null); setSelected(null); setError(null); };

  const onSens = (m: Sensitivity) => {
    setSens(m); localStorage.setItem('veritas.sens', m);
    if (current) { const nr = { ...refuse(current, m), id: current.id }; setCurrent(nr); setHistory((h) => h.map((x) => (x.id === nr.id ? nr : x))); }
  };

  // page-wide drop target + keyboard: Enter runs the scan when media is staged
  useEffect(() => {
    const over = (e: DragEvent) => e.preventDefault();
    const drop = (e: DragEvent) => { e.preventDefault(); if (e.dataTransfer?.files.length && !running.current) onFiles(Array.from(e.dataTransfer.files)); };
    const key = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (e.key === 'Enter' && !/INPUT|TEXTAREA|SELECT|BUTTON/.test(tag) && !lab && !settings) void run();
    };
    window.addEventListener('dragover', over); window.addEventListener('drop', drop); window.addEventListener('keydown', key);
    return () => { window.removeEventListener('dragover', over); window.removeEventListener('drop', drop); window.removeEventListener('keydown', key); };
  }, [onFiles, run, lab, settings]);

  const exportJson = () => {
    const data = history.map((r) => ({ name: r.info.name, verdict: r.verdict, scored: r.scored, aiPercent: r.scored ? r.aiPercent : null, realPercent: r.scored ? r.realPercent : null, confidence: r.confidence, confidenceLevel: r.confidenceLevel, lean: r.lean ?? null, limits: r.limits, mode: r.mode, rule: r.rule, signals: r.signals.filter((s) => s.assessed).map((s) => ({ id: s.id, aiScore: +s.aiScore.toFixed(3), weight: +s.weight.toFixed(3), measurement: s.measurement })) }));
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    a.download = 'veritasai-scans.json'; a.click();
  };

  return (
    <LangContext.Provider value={ctx}>
      <div className="min-h-screen bg-obsidian-950 pb-40 text-ink-200 antialiased">
        <input ref={input} type="file" accept={ACCEPT} hidden data-testid="file-input" onChange={(e) => { const f = Array.from(e.target.files ?? []); e.target.value = ''; onFiles(f); }} />
        <Header hybrid={configuredProviders().length > 0} busy={!!busy} sens={sens} onSens={onSens} onLab={() => setLab(true)}
          onSettings={() => setSettings(true)} onHome={clear} />

        {!current && !busy && (
          <section className="border-b border-line bg-white" data-testid="hero">
            <div className="vx-dots mx-auto max-w-[1240px] px-5 py-9 sm:py-11">
              <span className="inline-flex items-center gap-2 rounded-full bg-teal-soft px-3 py-1 text-xs font-semibold text-teal-dark">
                <span className="h-1.5 w-1.5 rounded-full bg-gold" />{t('hero.kicker')}
              </span>
              <h1 className="mt-3 max-w-3xl text-[30px] font-extrabold leading-[1.15] tracking-tight text-navy sm:text-[40px]">{t('hero.title')}</h1>
              <p className="mt-3 max-w-2xl text-[15px] leading-relaxed text-ink-400">{t('hero.sub')}</p>
            </div>
          </section>
        )}

        <main className="mx-auto max-w-[1240px] space-y-5 px-5 pt-6">
          {error && (
            <div role="alert" data-testid="error" className="flex items-start gap-3 rounded-2xl border border-ai/30 bg-ai-soft p-4 text-sm text-ink-100">
              <Icon name="alert" className="mt-0.5 h-4 w-4 shrink-0 text-ai" />
              <div className="flex-1"><b className="text-ai">{error.title}</b><p className="mt-0.5 text-ink-300">{error.msg}</p></div>
              <button onClick={() => setError(null)} className="rounded text-xs text-ink-400 underline hover:text-ink-200">{t('err.retry')}</button>
            </div>
          )}

          <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.45fr)_minmax(340px,1fr)]" data-testid={current ? 'result' : undefined} data-verdict={current?.verdict}>
            <div className="order-2 min-w-0 lg:order-1">
              {current && !busy ? <Evidence r={current} selected={selected} />
                : staged ? <MediaStage staged={staged} scanning={!!busy} stage={busy?.stage} pct={busy?.pct} />
                : <Dropzone onPick={() => input.current?.click()} onFiles={onFiles} />}
            </div>
            {/* On phones the verdict comes first (order-1); on desktop it sits in the right column. */}
            <div className={`min-w-0 lg:sticky lg:top-20 lg:order-2 ${current && !busy ? 'order-1' : 'order-3'}`}>
              {busy && staged ? <ScanPanel kind={staged.kind} stage={busy.stage} pct={busy.pct} />
                : current ? <VerdictPanel key={current.id + current.sensitivity} r={current} />
                : <ReadyPanel kind={staged?.kind ?? null} sens={sens} api={configuredProviders().length > 0} />}
            </div>
          </div>

          {current && !busy && (
            <Collapse title={t('ui.technical')} testid="technical">
              <div className="space-y-5 pt-4">
                <PillarBars r={current} />
                <Notes r={current} />
                <Traces r={current} />
                <Signals r={current} selected={selected} onSelect={setSelected} />
                <div className="grid gap-5 sm:grid-cols-2"><Details r={current} /><Providers r={current} /></div>
              </div>
            </Collapse>
          )}

          {history.length > 0 && (
            <Collapse title={`${t('ui.history')} · ${history.length}`} testid="history-toggle">
              <div className="pt-4">
                <History items={history} currentId={current?.id} onOpen={(r) => { setCurrent(r); setSelected(null); window.scrollTo({ top: 0, behavior: 'smooth' }); }} onClear={() => { setHistory([]); setCurrent(null); }} onExport={exportJson} />
              </div>
            </Collapse>
          )}
          <footer className="pt-4 text-center text-xs text-ink-500">{t('footer')}</footer>
        </main>

        <ActionBar staged={staged} busy={busy} hasResult={!!current} sens={sens} onPick={() => input.current?.click()} onSample={onSample} onClear={clear} onRun={() => void run()} />
        {settings && <Settings onClose={() => setSettings(false)} onSaved={() => bump((n) => n + 1)} />}
        {lab && <HiggsfieldLab onClose={() => setLab(false)} onSample={onSample} onAsset={(f, label) => { stage(f, { label, expected: 'ai' }); setLab(false); }} />}
      </div>
    </LangContext.Provider>
  );
}

function Collapse({ title, children, testid }: { title: string; children: React.ReactNode; testid: string }) {
  return (
    <details className="group rounded-2xl border border-line bg-white px-5 py-3.5 shadow-card open:pb-5" data-testid={testid}>
      <summary className="flex cursor-pointer list-none items-center justify-between text-sm font-medium text-ink-300 marker:hidden hover:text-ink-100">
        {title}<span className="text-ink-500 transition group-open:rotate-180">⌄</span>
      </summary>
      {children}
    </details>
  );
}
