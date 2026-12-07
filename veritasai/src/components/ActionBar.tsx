import { useT } from '../i18n';
import { bytes } from '../lib/format';
import { SAMPLES, type Sample } from '../lib/samples';
import type { Sensitivity } from '../lib/types';
import type { Staged } from './Stage';
import { Icon, cx } from './ui';

interface Props {
  staged: Staged | null; busy: { pct: number } | null; hasResult: boolean; sens: Sensitivity;
  onPick: () => void; onSample: (s: Sample) => void; onClear: () => void; onRun: () => void;
}

/** The single, deliberate place where a scan is started: target on the left, controls in the middle, primary action on the right. */
export function ActionBar({ staged, busy, hasResult, sens, onPick, onSample, onClear, onRun }: Props) {
  const { t, lang } = useT();
  const field = 'h-9 rounded-lg border border-line bg-obsidian-850 text-[13px] text-ink-200 outline-none transition hover:border-ink-500 focus-visible:border-signal disabled:opacity-50';
  const canRun = !!staged && !busy;
  return (
    <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-obsidian-950/95 backdrop-blur" data-testid="action-bar">
      <div className="mx-auto flex max-w-[1240px] flex-wrap items-center gap-3 px-5 py-3 sm:flex-nowrap">
        {/* target */}
        <div className="flex min-w-0 flex-1 items-center gap-3" data-testid="target">
          <span className="grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-md border border-line bg-obsidian-850 text-ink-500">
            {staged?.kind === 'image' ? <img src={staged.url} alt="" className="h-full w-full object-cover" /> : <Icon name={staged?.kind === 'video' ? 'video' : staged?.kind === 'audio' ? 'audio' : 'image'} />}
          </span>
          <div className="min-w-0">
            <p className="truncate text-[13px] text-ink-100">{staged ? staged.file.name : t('ui.noTarget')}</p>
            <p className="tnum truncate text-[11px] text-ink-500">{staged ? `${t(`kind.${staged.kind}`)} · ${bytes(staged.file.size)}` : t('ui.loadHint')}</p>
          </div>
        </div>

        {/* source controls */}
        <div className="flex items-center gap-2">
          <button onClick={onPick} disabled={!!busy} data-testid="upload-btn" className={cx(field, 'inline-flex items-center gap-2 px-3 hover:text-ink-100')}>
            <Icon name="upload" className="h-4 w-4" /><span className="hidden md:inline">{t('drop.browse')}</span>
          </button>
          <select className={cx(field, 'w-[150px] px-2 md:w-[200px]')} data-testid="sample-select" disabled={!!busy} value="" aria-label={t('ui.samples')}
            onChange={(e) => { const s = SAMPLES.find((x) => x.id === e.target.value); if (s) onSample(s); }}>
            <option value="">{t('ui.pick')}</option>
            <optgroup label={t('samples.real')}>{SAMPLES.filter((s) => s.expected === 'authentic').map((s) => <option key={s.id} value={s.id}>{s.title[lang]}</option>)}</optgroup>
            <optgroup label={t('samples.ai')}>{SAMPLES.filter((s) => s.expected === 'ai').map((s) => <option key={s.id} value={s.id}>{s.title[lang]}</option>)}</optgroup>
          </select>
          <button onClick={onClear} disabled={!staged || !!busy} data-testid="clear-btn" className={cx(field, 'px-3 hover:text-ink-100')}>{t('ui.clear')}</button>
        </div>

        {/* primary action */}
        <button onClick={onRun} disabled={!canRun} data-testid="run-scan"
          className={cx('group inline-flex h-11 min-w-[220px] items-center justify-between gap-4 rounded-lg px-4 text-start transition',
            canRun ? 'bg-signal text-white hover:bg-[#2f74e6] active:translate-y-px' : 'cursor-not-allowed bg-obsidian-700 text-ink-500')}>
          <span className="leading-tight">
            <span className="block text-[14px] font-semibold">{busy ? `${t('ui.scanning')} ${Math.round(busy.pct)}%` : hasResult ? t('ui.rescan') : t('ui.run')}</span>
            <span className={cx('block text-[11px]', canRun ? 'text-white/75' : 'text-ink-500')}>{t(`sens.${sens}`)}{staged ? ` · ${t(`kind.${staged.kind}`)}` : ''}</span>
          </span>
          {busy ? <span className="vx-spin h-4 w-4 rounded-full border-2 border-white/40 border-t-white" /> : <Icon name="scan" className="h-5 w-5 opacity-90" />}
        </button>
      </div>
    </div>
  );
}
