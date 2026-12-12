import { useEffect, useState } from 'react';
import { useT } from '../i18n';
import type { MediaKind } from '../lib/types';
import { Icon, cx } from './ui';

export interface Staged { file: File; url: string; kind: MediaKind; sampleOf?: { label: string; expected: 'ai' | 'authentic' } }

/** Media stage shown before and during a scan. The scan overlay is pure CSS so it never blocks the analysis thread. */
export function MediaStage({ staged, scanning, stage, pct }: { staged: Staged; scanning: boolean; stage?: string; pct?: number }) {
  const { t } = useT();
  const [dims, setDims] = useState<string>('');
  const [failed, setFailed] = useState(false);
  useEffect(() => { setDims(''); setFailed(false); }, [staged.url]);
  const onFail = () => setFailed(true);
  return (
    <section className="overflow-hidden rounded-2xl border border-line bg-obsidian-850 shadow-card" data-testid="stage">
      <header className="flex h-12 items-center justify-between gap-3 border-b border-line px-4">
        <div className="flex min-w-0 items-center gap-2 text-xs text-ink-400">
          <Icon name={staged.kind === 'video' ? 'video' : staged.kind === 'audio' ? 'audio' : 'image'} className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate text-ink-300">{staged.file.name}</span>
          {dims && <span className="tnum hidden font-mono text-ink-500 sm:inline">{dims}</span>}
        </div>
        <span data-testid="stage-status" className={cx('inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold', scanning ? 'bg-teal-soft text-teal-dark' : failed ? 'bg-ai-soft text-ai' : 'bg-gold-soft text-gold-dark')}>
          <span className={cx('h-1.5 w-1.5 rounded-full', scanning ? 'vx-tick bg-teal' : failed ? 'bg-ai' : 'bg-gold')} />
          {scanning ? t('ui.scanning') : failed ? t('ui.stageFailed') : t('ui.ready')}
        </span>
      </header>
      <div className="vx-dots grid min-h-[380px] place-items-center bg-obsidian-900 p-5">
        <div className="relative inline-block max-w-full">
          {failed && (
            <div className="flex max-w-sm flex-col items-center gap-3 py-12 text-center" data-testid="stage-failed">
              <span className="grid h-12 w-12 place-items-center rounded-2xl bg-ai-soft"><Icon name="alert" className="h-6 w-6 text-ai" /></span>
              <p className="text-sm font-semibold text-navy">{t('ui.stageFailed')}</p>
              <p className="text-xs leading-relaxed text-ink-400">{t('ui.stageFailedHint')}</p>
            </div>
          )}
          {staged.kind === 'image' && !failed && (
            <img src={staged.url} alt={staged.file.name} className="block max-h-[540px] max-w-full rounded-xl shadow-card" data-testid="stage-media" onError={onFail}
              onLoad={(e) => setDims(`${e.currentTarget.naturalWidth}×${e.currentTarget.naturalHeight}`)} />
          )}
          {staged.kind === 'video' && !failed && (
            <video src={staged.url} muted playsInline controls={!scanning} preload="metadata" className="block max-h-[540px] max-w-full rounded-xl shadow-card" data-testid="stage-media" onError={onFail}
              onLoadedMetadata={(e) => { const d = e.currentTarget.duration; setDims(`${e.currentTarget.videoWidth}×${e.currentTarget.videoHeight}${Number.isFinite(d) ? ` · ${d.toFixed(1)}s` : ''}`); }} />
          )}
          {staged.kind === 'audio' && !failed && (
            <div className="flex w-[min(560px,80vw)] flex-col items-center gap-5 py-10" data-testid="stage-media">
              <Bars active={scanning} />
              {!scanning && <audio controls src={staged.url} className="w-full" onError={onFail} aria-label={staged.file.name} />}
            </div>
          )}
          {scanning && <ScanOverlay stage={stage} pct={pct} />}
        </div>
      </div>
    </section>
  );
}

function ScanOverlay({ stage, pct = 0 }: { stage?: string; pct?: number }) {
  const { t } = useT();
  const corner = 'absolute h-6 w-6 border-teal';
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-xl" data-testid="scan-overlay" aria-hidden>
      <div className="vx-grid absolute inset-0 bg-navy/15" />
      <div className="vx-beam" />
      <div className="vx-reticle absolute inset-[7%]">
        <span className={cx(corner, 'start-0 top-0 border-s-[3px] border-t-[3px] rounded-ss-lg')} />
        <span className={cx(corner, 'end-0 top-0 border-e-[3px] border-t-[3px] rounded-se-lg')} />
        <span className={cx(corner, 'bottom-0 start-0 border-b-[3px] border-s-[3px] rounded-es-lg')} />
        <span className={cx(corner, 'bottom-0 end-0 border-b-[3px] border-e-[3px] rounded-ee-lg')} />
      </div>
      <div className="absolute bottom-3 start-3 flex items-center gap-2 rounded-full bg-white/95 px-3 py-1.5 text-[11px] font-semibold text-navy shadow-card">
        <span className="vx-spin h-3 w-3 rounded-full border-2 border-teal border-t-transparent" />
        <span key={stage} className="vx-rise">{stage ? t(stage) : t('ui.scanning')}</span>
        <span className="tnum rounded-full bg-teal-dark px-1.5 font-mono text-white">{Math.round(pct)}%</span>
      </div>
    </div>
  );
}

function Bars({ active }: { active: boolean }) {
  const h = [18, 34, 52, 30, 64, 44, 26, 58, 38, 22, 48, 60, 28, 40, 54, 24, 36, 50, 20, 42];
  return (
    <div className="flex h-16 items-center gap-1.5">
      {h.map((v, i) => <span key={i} className={cx('w-1.5 rounded-full', active ? 'vx-tick bg-teal' : 'bg-obsidian-500')} style={{ height: v, animationDelay: `${i * 60}ms` }} />)}
    </div>
  );
}
