import { useT } from '../i18n';
import { SAMPLES, type Sample } from '../lib/samples';
import type { Sensitivity } from '../lib/types';
import { Icon, cx } from './ui';

interface Props {
  hybrid: boolean; busy: boolean; sens: Sensitivity;
  onSettings: () => void; onHome: () => void; onPick: () => void; onSample: (s: Sample) => void; onSens: (s: Sensitivity) => void;
}

export function Header({ hybrid, busy, sens, onSettings, onHome, onPick, onSample, onSens }: Props) {
  const { t, lang, setLang } = useT();
  const field = 'h-9 rounded-lg border border-line bg-obsidian-850 text-[13px] text-ink-200 outline-none transition hover:border-ink-500 focus-visible:border-signal';
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-obsidian-950">
      <div className="mx-auto flex max-w-[1240px] flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3">
        <button onClick={onHome} className="flex items-center gap-2 text-start" aria-label="VeritasAI home">
          <span className="grid h-7 w-7 place-items-center rounded-md bg-signal text-white"><Icon name="shield" className="h-4 w-4" /></span>
          <span className="text-[15px] font-semibold tracking-tight text-ink-100">VeritasAI</span>
        </button>

        <div className="order-3 flex w-full flex-wrap items-center gap-2 sm:order-none sm:w-auto sm:flex-1 sm:justify-center">
          <button onClick={onPick} disabled={busy} data-testid="upload-btn" className={cx(field, 'inline-flex items-center gap-2 border-dashed px-3 hover:text-ink-100 disabled:opacity-50')}>
            <Icon name="upload" className="h-4 w-4" />{t('drop.browse')}
          </button>
          <select className={cx(field, 'max-w-[220px] px-2')} data-testid="sample-select" disabled={busy} value="" aria-label={t('samples.title')}
            onChange={(e) => { const s = SAMPLES.find((x) => x.id === e.target.value); if (s) onSample(s); }}>
            <option value="">{t('ui.pick')}</option>
            <optgroup label={t('samples.real')}>{SAMPLES.filter((s) => s.expected === 'authentic').map((s) => <option key={s.id} value={s.id}>{s.title[lang]}</option>)}</optgroup>
            <optgroup label={t('samples.ai')}>{SAMPLES.filter((s) => s.expected === 'ai').map((s) => <option key={s.id} value={s.id}>{s.title[lang]}</option>)}</optgroup>
          </select>
          <div className="inline-flex h-9 items-center rounded-lg border border-line bg-obsidian-850 p-0.5" role="radiogroup" aria-label={t('sens.label')} data-testid="sensitivity">
            {(['balanced', 'strict'] as const).map((m) => (
              <button key={m} role="radio" aria-checked={sens === m} onClick={() => onSens(m)} data-testid={`sens-${m}`}
                className={cx('h-7 rounded-md px-2.5 text-xs transition', sens === m ? 'bg-obsidian-600 text-ink-100' : 'text-ink-400 hover:text-ink-200')}>
                {t(`sens.${m}`)}
              </button>
            ))}
          </div>
        </div>

        <div className="ms-auto flex items-center gap-2 sm:ms-0">
          <button onClick={onSettings} title={t('mode.heuristicHint')} data-testid="mode-badge" className="hidden items-center gap-1.5 rounded-md px-2 py-1 text-xs text-ink-400 transition hover:text-ink-100 md:inline-flex">
            <span className={cx('h-1.5 w-1.5 rounded-full', hybrid ? 'bg-real' : 'bg-ink-500')} />
            {hybrid ? t('mode.hybrid') : t('mode.heuristic')}
          </button>
          <button onClick={onSettings} className="grid h-9 w-9 place-items-center rounded-lg border border-line text-ink-400 transition hover:text-ink-100" aria-label={t('mode.settings')}><Icon name="gear" /></button>
          <button onClick={() => setLang(lang === 'en' ? 'he' : 'en')} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-line px-3 text-xs text-ink-300 transition hover:text-ink-100" data-testid="lang-toggle">
            <Icon name="globe" className="h-3.5 w-3.5" />{t('lang.switch')}
          </button>
        </div>
      </div>
    </header>
  );
}
