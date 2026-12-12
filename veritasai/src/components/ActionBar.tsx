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

/** Floating quick-bar: the one deliberate place a scan starts — target, source controls, and the teal scan trigger. */
export function ActionBar({ staged, busy, hasResult, sens, onPick, onSample, onClear, onRun }: Props) {
  const { t, lang } = useT();
  const ctl = 'h-10 rounded-full border border-line bg-white text-[13px] font-medium text-ink-300 outline-none transition hover:border-teal/50 hover:text-teal-dark focus-visible:ring-2 focus-visible:ring-teal-ring disabled:opacity-45';
  const canRun = !!staged && !busy;
  // Phones get the short placeholder so the native select never clips mid-word.
  const narrow = typeof window !== 'undefined' && window.matchMedia?.('(max-width: 767px)').matches;
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-3 z-30 px-3 sm:bottom-5" data-testid="action-bar">
      <div className="pointer-events-auto mx-auto flex max-w-[1000px] flex-wrap items-center gap-2 rounded-[28px] border border-line bg-white/95 p-2 shadow-pill backdrop-blur sm:flex-nowrap sm:rounded-full">
        {/* target */}
        <div className="flex min-w-0 flex-1 items-center gap-2.5 ps-1" data-testid="target">
          <span className={cx('grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-full', staged ? 'ring-2 ring-teal/40' : 'bg-teal-soft text-teal-dark')}>
            {staged?.kind === 'image' ? <img src={staged.url} alt="" className="h-full w-full object-cover" /> : <Icon name={staged?.kind === 'video' ? 'video' : staged?.kind === 'audio' ? 'audio' : 'search'} />}
          </span>
          <div className="min-w-0">
            <p className="truncate text-[13px] font-semibold text-navy">{staged ? staged.file.name : t('ui.noTarget')}</p>
            <p className="tnum truncate text-[11px] text-ink-500">{staged ? `${t(`kind.${staged.kind}`)} · ${bytes(staged.file.size)}` : t('ui.loadHint')}</p>
          </div>
        </div>

        {/* source controls */}
        <div className="flex items-center gap-1.5">
          <button onClick={onPick} disabled={!!busy} data-testid="upload-btn" className={cx(ctl, 'inline-flex items-center gap-2 px-3.5')} aria-label={t('drop.browse')}>
            <Icon name="upload" className="h-4 w-4" /><span className="hidden md:inline">{t('drop.browse')}</span>
          </button>
          <select className={cx(ctl, 'w-[128px] px-3 md:w-[180px]')} data-testid="sample-select" disabled={!!busy} value="" aria-label={t('ui.samples')}
            onChange={(e) => { const s = SAMPLES.find((x) => x.id === e.target.value); if (s) onSample(s); }}>
            <option value="">{narrow ? t('ui.samples') : t('ui.pick')}</option>
            <optgroup label={t('samples.real')}>{SAMPLES.filter((s) => s.expected === 'authentic').map((s) => <option key={s.id} value={s.id}>{s.title[lang]}</option>)}</optgroup>
            <optgroup label={t('samples.ai')}>{SAMPLES.filter((s) => s.expected === 'ai').map((s) => <option key={s.id} value={s.id}>{s.title[lang]}</option>)}</optgroup>
          </select>
          <button onClick={onClear} disabled={!staged || !!busy} data-testid="clear-btn" className={cx(ctl, 'grid w-10 place-items-center sm:w-auto sm:px-3.5')} aria-label={t('ui.clear')}>
            <Icon name="x" className="h-4 w-4 sm:hidden" /><span className="hidden sm:inline">{t('ui.clear')}</span>
          </button>
        </div>

        {/* primary action */}
        <button onClick={onRun} disabled={!canRun} data-testid="run-scan"
          className={cx('relative inline-flex h-12 w-full items-center justify-between gap-4 overflow-hidden rounded-full ps-5 pe-2 text-start transition sm:w-auto sm:min-w-[236px]',
            canRun ? 'bg-teal-dark text-white shadow-[0_8px_20px_rgba(11,122,131,0.32)] hover:bg-navy active:scale-[0.99]' : busy ? 'bg-teal-dark text-white' : 'cursor-not-allowed bg-obsidian-700 text-ink-500')}>
          {busy && <span className="absolute inset-y-0 start-0 bg-white/15 transition-[width] duration-300" style={{ width: `${busy.pct}%` }} />}
          <span className="relative leading-tight">
            <span className="block text-[14.5px] font-bold">{busy ? `${t('ui.scanning')} ${Math.round(busy.pct)}%` : hasResult ? t('ui.rescan') : t('ui.run')}</span>
            <span className={cx('block text-[11px]', canRun || busy ? 'text-white/80' : 'text-ink-500')}>{t(`sens.${sens}`)}{staged ? ` · ${t(`kind.${staged.kind}`)}` : ''}</span>
          </span>
          <span className={cx('relative grid h-9 w-9 place-items-center rounded-full', canRun || busy ? 'bg-white/20' : 'bg-obsidian-600')}>
            {busy ? <span className="vx-spin h-4 w-4 rounded-full border-2 border-white/40 border-t-white" /> : <Icon name="scan" className="h-[18px] w-[18px]" strokeWidth={2} />}
          </span>
        </button>
      </div>
    </div>
  );
}
