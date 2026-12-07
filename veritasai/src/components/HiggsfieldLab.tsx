import { useEffect, useRef, useState } from 'react';
import { useT } from '../i18n';
import { HF_PRESETS, hfFetchAsset, hfGenerate, hfStatus, hfWait, type HfJob, type HfStatus } from '../lib/higgsfield';
import { SAMPLES, type Sample } from '../lib/samples';
import { Icon, cx } from './ui';

/** Side drawer: generate reference media with Higgsfield (via the proxy) or open bundled generator outputs. */
export function HiggsfieldLab({ onClose, onAsset, onSample }: { onClose: () => void; onAsset: (f: File, label: string) => void; onSample: (s: Sample) => void }) {
  const { t, lang } = useT();
  const [st, setSt] = useState<HfStatus | null>(null);
  const [preset, setPreset] = useState(HF_PRESETS[0]);
  const [prompt, setPrompt] = useState(HF_PRESETS[0].prompt);
  const [job, setJob] = useState<HfJob | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => { void hfStatus().then(setSt); return () => abort.current?.abort(); }, []);
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [onClose]);

  const generate = async () => {
    setErr(null); setBusy(true); setJob(null);
    abort.current = new AbortController();
    try {
      const id = await hfGenerate({ prompt, aspect: preset.aspect, kind: preset.kind });
      const done = await hfWait(id, setJob, abort.current.signal);
      if (done.status === 'failed') throw new Error(done.error || t('lab.failed'));
      const file = await hfFetchAsset(done, preset);
      onAsset(file, `Higgsfield · ${t(preset.label)}`);
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  const library = SAMPLES.filter((s) => s.generator);
  const ready = !!st?.configured;
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-navy/40 backdrop-blur-[2px]" onClick={onClose} role="dialog" aria-modal aria-label={t('lab.title')} data-testid="hf-lab">
      <aside className="vx-rise flex h-full w-full max-w-[460px] flex-col border-s border-line bg-obsidian-950" onClick={(e) => e.stopPropagation()}>
        <header className="flex items-start justify-between gap-4 border-b border-line px-6 py-5">
          <div>
            <h2 className="text-[15px] font-semibold text-ink-100">{t('lab.title')}</h2>
            <p className="mt-1 text-xs leading-relaxed text-ink-400">{t('lab.sub')}</p>
          </div>
          <button onClick={onClose} className="grid h-8 w-8 shrink-0 place-items-center rounded-md border border-line text-ink-400 hover:text-ink-100" aria-label="close"><Icon name="x" /></button>
        </header>

        <div className="flex-1 space-y-7 overflow-y-auto px-6 py-6">
          <div className="flex items-center gap-2 text-xs" data-testid="hf-status" data-configured={ready}>
            <span className={cx('h-1.5 w-1.5 rounded-full', ready ? 'bg-real' : 'bg-ink-500')} />
            <span className={ready ? 'text-ink-200' : 'text-ink-400'}>{st === null ? '…' : ready ? `${t('lab.connected')}${st.mock ? ' · mock' : ''}` : t('lab.notConfigured')}</span>
          </div>

          <section>
            <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-ink-500">{t('lab.preset')}</p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              {HF_PRESETS.map((p) => (
                <button key={p.id} onClick={() => { setPreset(p); setPrompt(p.prompt); }} data-testid={`hf-preset-${p.id}`}
                  className={cx('rounded-lg border px-3 py-2.5 text-start transition', preset.id === p.id ? 'border-signal bg-signal-soft' : 'border-line bg-obsidian-850 hover:border-ink-500')}>
                  <span className="flex items-center gap-1.5 text-[13px] text-ink-100"><Icon name={p.kind === 'video' ? 'video' : 'image'} className="h-3.5 w-3.5 text-ink-400" />{t(p.label)}</span>
                  <span className="mt-1 block text-[10.5px] uppercase tracking-[0.08em] text-ink-500">{p.stresses.map((s) => t(`cat.${s}`)).join(' · ')}</span>
                </button>
              ))}
            </div>
            <label className="mt-4 block text-[11px] font-medium uppercase tracking-[0.12em] text-ink-500" htmlFor="hf-prompt">{t('lab.prompt')}</label>
            <textarea id="hf-prompt" value={prompt} onChange={(e) => setPrompt(e.target.value)} rows={4} dir="ltr" data-testid="hf-prompt"
              className="mt-2 w-full resize-none rounded-lg border border-line bg-obsidian-850 p-3 text-[13px] leading-relaxed text-ink-200 outline-none focus:border-signal" />
            <button onClick={generate} disabled={!ready || busy || !prompt.trim()} data-testid="hf-generate"
              className={cx('mt-3 inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg text-[13px] font-semibold transition',
                ready && !busy ? 'bg-signal text-white hover:bg-[#0E8A94]' : 'cursor-not-allowed bg-obsidian-700 text-ink-500')}>
              {busy && <span className="vx-spin h-3.5 w-3.5 rounded-full border-2 border-white/40 border-t-white" />}
              {busy ? `${t('lab.generating')} ${job ? `· ${job.status}` : ''}` : t('lab.generate')}
            </button>
            {err && <p className="mt-2 text-xs text-ai" data-testid="hf-error">{t('lab.failed')}: {err}</p>}
          </section>

          <section>
            <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-ink-500">{t('lab.library')}</p>
            <p className="mt-1 text-xs text-ink-500">{t('lab.libSub')}</p>
            <div className="mt-3 grid grid-cols-2 gap-2" data-testid="hf-library">
              {library.map((s) => (
                <button key={s.id} onClick={() => onSample(s)} data-testid={`lib-${s.id}`} className="group overflow-hidden rounded-lg border border-line bg-obsidian-850 text-start transition hover:border-ink-500">
                  <img src={`${import.meta.env.BASE_URL}samples/${s.file}`} alt="" loading="lazy" className="aspect-square w-full object-cover opacity-90 transition group-hover:opacity-100" />
                  <span className="block px-2.5 py-2">
                    <span className="block truncate text-[12px] text-ink-100">{s.title[lang]}</span>
                    <span className="block text-[10.5px] text-ink-500">{s.generator}</span>
                  </span>
                </button>
              ))}
            </div>
          </section>
        </div>
      </aside>
    </div>
  );
}
