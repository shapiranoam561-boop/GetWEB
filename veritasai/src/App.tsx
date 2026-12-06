import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Details, Notes, Providers } from './components/Details';
import { Evidence } from './components/Evidence';
import { Header } from './components/Header';
import { History } from './components/History';
import { Progress } from './components/Progress';
import { Settings } from './components/Settings';
import { Signals } from './components/Signals';
import { Traces } from './components/Traces';
import { Dropzone } from './components/Upload';
import { PillarBars, VerdictCard } from './components/Verdict';
import { Icon } from './components/ui';
import { LangContext, translate, type Lang } from './i18n';
import { analyzeFile, kindOf, refuse, ACCEPT } from './lib/engine';
import { configuredProviders } from './lib/providers';
import { mimeOf, type Sample } from './lib/samples';
import type { AnalysisResult, Sensitivity, Signal } from './lib/types';

export default function App() {
  const [lang, setLang] = useState<Lang>(() => (localStorage.getItem('veritas.lang') as Lang) || (navigator.language.startsWith('he') ? 'he' : 'en'));
  const [history, setHistory] = useState<AnalysisResult[]>([]);
  const [current, setCurrent] = useState<AnalysisResult | null>(null);
  const [busy, setBusy] = useState<{ name: string; stage: string; pct: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Signal | null>(null);
  const [settings, setSettings] = useState(false);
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

  const run = useCallback(async (file: File, sampleOf?: AnalysisResult['sampleOf']) => {
    if (running.current) return;
    running.current = true; setError(null); setSelected(null);
    setBusy({ name: file.name, stage: 'stage.metadata', pct: 1 });
    try {
      const res = await analyzeFile(file, { sampleOf, sensitivity: sens, progress: (stage, pct) => setBusy({ name: file.name, stage, pct }) });
      setCurrent(res); setHistory((h) => [res, ...h]);
      window.scrollTo({ top: 0 });
    } catch (e) {
      console.error('[VeritasAI] analysis failed', e);
      setError((e as Error).message || String(e));
    } finally { running.current = false; setBusy(null); }
  }, [sens]);

  const onFiles = useCallback(async (files: File[]) => {
    for (const f of files) {
      if (!kindOf(f)) { setError(`${f.name}: ${translate(lang, 'drop.hint')}`); continue; }
      await run(f);
    }
  }, [run, lang]);

  const onSample = useCallback(async (s: Sample) => {
    try {
      const resp = await fetch(`${import.meta.env.BASE_URL}samples/${s.file}`);
      if (!resp.ok) throw new Error(`Sample not found (${resp.status})`);
      const blob = await resp.blob();
      await run(new File([blob], s.file, { type: mimeOf(s.file) }), { label: s.title[lang], expected: s.expected });
    } catch (e) { setError((e as Error).message); }
  }, [run, lang]);

  const onSens = (m: Sensitivity) => {
    setSens(m); localStorage.setItem('veritas.sens', m);
    if (current) { const nr = { ...refuse(current, m), id: current.id }; setCurrent(nr); setHistory((h) => h.map((x) => (x.id === nr.id ? nr : x))); }
  };

  // page-wide drop target so the compact header needs no big dropzone
  useEffect(() => {
    const over = (e: DragEvent) => e.preventDefault();
    const drop = (e: DragEvent) => { e.preventDefault(); if (e.dataTransfer?.files.length && !running.current) void onFiles(Array.from(e.dataTransfer.files)); };
    window.addEventListener('dragover', over); window.addEventListener('drop', drop);
    return () => { window.removeEventListener('dragover', over); window.removeEventListener('drop', drop); };
  }, [onFiles]);

  const exportJson = () => {
    const data = history.map((r) => ({ name: r.info.name, verdict: r.verdict, aiPercent: r.aiPercent, realPercent: r.realPercent, confidence: r.confidence, mode: r.mode, pillars: Object.fromEntries(Object.entries(r.pillars).map(([k, v]) => [k, v.applicable ? v.aiPercent : null])), signals: r.signals.filter((s) => s.assessed).map((s) => ({ id: s.id, aiScore: +s.aiScore.toFixed(3), weight: +s.weight.toFixed(3), measurement: s.measurement })) }));
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    a.download = 'veritasai-scans.json'; a.click();
  };

  const { t } = ctx;
  return (
    <LangContext.Provider value={ctx}>
      <div className="min-h-screen bg-obsidian-950 text-ink-200 antialiased">
        <input ref={input} type="file" accept={ACCEPT} multiple hidden data-testid="file-input" onChange={(e) => { const f = Array.from(e.target.files ?? []); e.target.value = ''; if (f.length) void onFiles(f); }} />
        <Header hybrid={configuredProviders().length > 0} busy={!!busy} sens={sens} onSens={onSens} onSample={onSample}
          onPick={() => input.current?.click()} onSettings={() => setSettings(true)} onHome={() => { setCurrent(null); setError(null); }} />
        <main className="mx-auto max-w-[1240px] space-y-6 px-5 pb-16 pt-8">
          {error && (
            <div role="alert" data-testid="error" className="mx-auto flex max-w-3xl items-start gap-3 rounded-xl border border-ai/30 bg-ai-soft p-4 text-sm text-ink-100">
              <Icon name="alert" className="mt-0.5 h-4 w-4 shrink-0 text-ai" />
              <div className="flex-1"><b className="text-ai">{t('err.title')}</b><p className="mt-0.5 text-ink-300">{error}</p></div>
              <button onClick={() => setError(null)} className="text-xs text-ink-400 underline">{t('err.retry')}</button>
            </div>
          )}

          {busy && <Progress {...busy} />}
          {!busy && !current && <div className="pt-10"><Dropzone onPick={() => input.current?.click()} onFiles={onFiles} /></div>}

          {current && !busy && (
            <div className="animate-fadeUp space-y-6" data-testid="result" data-verdict={current.verdict}>
              <div className="flex items-center justify-between gap-3">
                <h2 className="min-w-0 truncate text-sm font-medium text-ink-300">{current.info.name}</h2>
                <button onClick={() => { setCurrent(null); setSelected(null); }} className="inline-flex shrink-0 items-center gap-1.5 text-xs text-ink-400 hover:text-ink-100"><Icon name="upload" className="h-3.5 w-3.5" />{t('action.new')}</button>
              </div>
              <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
                <Evidence r={current} selected={selected} />
                <VerdictCard r={current} />
              </div>

              <Collapse title={t('ui.technical')} testid="technical">
                <div className="space-y-6 pt-4">
                  <PillarBars r={current} />
                  <Notes r={current} />
                  <Traces r={current} />
                  <Signals r={current} selected={selected} onSelect={setSelected} />
                  <div className="grid gap-6 sm:grid-cols-2"><Details r={current} /><Providers r={current} /></div>
                </div>
              </Collapse>
            </div>
          )}

          {history.length > 0 && (
            <Collapse title={`${t('ui.history')} · ${history.length}`} testid="history-toggle">
              <div className="pt-4">
                <History items={history} currentId={current?.id} onOpen={(r) => { setCurrent(r); setSelected(null); window.scrollTo({ top: 0, behavior: 'smooth' }); }} onClear={() => { setHistory([]); setCurrent(null); }} onExport={exportJson} />
              </div>
            </Collapse>
          )}
          <footer className="pt-6 text-center text-xs text-ink-500">{t('footer')}</footer>
        </main>
        {settings && <Settings onClose={() => setSettings(false)} onSaved={() => bump((n) => n + 1)} />}
      </div>
    </LangContext.Provider>
  );
}

function Collapse({ title, children, testid }: { title: string; children: React.ReactNode; testid: string }) {
  return (
    <details className="group rounded-xl border border-line bg-obsidian-850 px-5 py-3.5 open:pb-5" data-testid={testid}>
      <summary className="flex cursor-pointer list-none items-center justify-between text-sm font-medium text-ink-300 marker:hidden hover:text-ink-100">
        {title}<span className="text-ink-500 transition group-open:rotate-180">⌄</span>
      </summary>
      {children}
    </details>
  );
}
