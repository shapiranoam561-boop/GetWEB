import { useEffect, useState } from 'react';
import { useT } from '../i18n';
import type { MediaKind } from '../lib/types';
import { Icon, cx } from './ui';

export interface Staged { file: File; url: string; kind: MediaKind; sampleOf?: { label: string; expected: 'ai' | 'authentic' } }

/** Media stage shown before and during a scan. The scan overlay is pure CSS so it never blocks the analysis thread. */
export function MediaStage({ staged, scanning, stage, pct }: { staged: Staged; scanning: boolean; stage?: string; pct?: number }) {
  const { t } = useT();
  const [dims, setDims] = useState<string>('');
  useEffect(() => setDims(''), [staged.url]);
  return (
    <section className="overflow-hidden rounded-xl border border-line bg-obsidian-850" data-testid="stage">
      <header className="flex h-11 items-center justify-between gap-3 border-b border-line px-4">
        <div className="flex min-w-0 items-center gap-2 text-xs text-ink-400">
          <Icon name={staged.kind === 'video' ? 'video' : staged.kind === 'audio' ? 'audio' : 'image'} className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate text-ink-300">{staged.file.name}</span>
          {dims && <span className="tnum hidden font-mono text-ink-500 sm:inline">{dims}</span>}
        </div>
        <span className={cx('inline-flex items-center gap-1.5 text-[11px] font-medium', scanning ? 'text-signal' : 'text-ink-500')}>
          <span className={cx('h-1.5 w-1.5 rounded-full', scanning ? 'vx-tick bg-signal' : 'bg-ink-500')} />
          {scanning ? t('ui.scanning') : t('ui.ready')}
        </span>
      </header>
      <div className="grid min-h-[360px] place-items-center bg-obsidian-950 p-4">
        <div className="relative inline-block max-w-full">
          {staged.kind === 'image' && (
            <img src={staged.url} alt={staged.file.name} className="block max-h-[540px] max-w-full rounded-md" data-testid="stage-media"
              onLoad={(e) => setDims(`${e.currentTarget.naturalWidth}×${e.currentTarget.naturalHeight}`)} />
          )}
          {staged.kind === 'video' && (
            <video src={staged.url} muted playsInline controls={!scanning} preload="metadata" className="block max-h-[540px] max-w-full rounded-md" data-testid="stage-media"
              onLoadedMetadata={(e) => setDims(`${e.currentTarget.videoWidth}×${e.currentTarget.videoHeight} · ${e.currentTarget.duration.toFixed(1)}s`)} />
          )}
          {staged.kind === 'audio' && (
            <div className="flex w-[min(560px,80vw)] flex-col items-center gap-5 py-10" data-testid="stage-media">
              <Bars active={scanning} />
              {!scanning && <audio controls src={staged.url} className="w-full" />}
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
  const corner = 'absolute h-5 w-5 border-signal';
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-md" data-testid="scan-overlay" aria-hidden>
      <div className="vx-grid absolute inset-0 bg-obsidian-950/25" />
      <div className="vx-beam" />
      <div className="vx-reticle absolute inset-[7%]">
        <span className={cx(corner, 'start-0 top-0 border-s border-t')} />
        <span className={cx(corner, 'end-0 top-0 border-e border-t')} />
        <span className={cx(corner, 'bottom-0 start-0 border-b border-s')} />
        <span className={cx(corner, 'bottom-0 end-0 border-b border-e')} />
      </div>
      <div className="absolute bottom-3 start-3 flex items-center gap-2 rounded-md border border-line bg-obsidian-950/90 px-2.5 py-1.5 text-[11px] text-ink-200">
        <span className="vx-spin h-3 w-3 rounded-full border border-signal border-t-transparent" />
        <span key={stage} className="vx-rise">{stage ? t(stage) : t('ui.scanning')}</span>
        <span className="tnum font-mono text-ink-500">{Math.round(pct)}%</span>
      </div>
    </div>
  );
}

function Bars({ active }: { active: boolean }) {
  const h = [18, 34, 52, 30, 64, 44, 26, 58, 38, 22, 48, 60, 28, 40, 54, 24, 36, 50, 20, 42];
  return (
    <div className="flex h-16 items-center gap-1.5">
      {h.map((v, i) => <span key={i} className={cx('w-1.5 rounded-full bg-ink-500', active && 'vx-tick')} style={{ height: v, animationDelay: `${i * 60}ms` }} />)}
    </div>
  );
}
