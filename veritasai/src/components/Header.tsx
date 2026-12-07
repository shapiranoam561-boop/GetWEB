import { useT } from '../i18n';
import type { Sensitivity } from '../lib/types';
import { Icon, cx } from './ui';

interface Props { hybrid: boolean; busy: boolean; sens: Sensitivity; onSettings: () => void; onHome: () => void; onSens: (s: Sensitivity) => void; onLab: () => void }

export function Header({ hybrid, busy, sens, onSettings, onHome, onSens, onLab }: Props) {
  const { t, lang, setLang } = useT();
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-obsidian-950/95 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-[1240px] items-center gap-4 px-5">
        <button onClick={onHome} className="flex items-center gap-2.5 text-start" aria-label="VeritasAI home">
          <Mark />
          <span className="text-[15px] font-semibold tracking-tight text-ink-100">VeritasAI</span>
          <span className="hidden border-s border-line ps-2.5 text-xs text-ink-500 md:inline">Forensic Studio</span>
        </button>

        <div className="ms-auto flex items-center gap-2">
          <div className="hidden h-9 items-center rounded-lg border border-line bg-obsidian-850 p-0.5 sm:inline-flex" role="radiogroup" aria-label={t('sens.label')} data-testid="sensitivity">
            {(['balanced', 'strict'] as const).map((m) => (
              <button key={m} role="radio" aria-checked={sens === m} onClick={() => onSens(m)} data-testid={`sens-${m}`} disabled={busy}
                className={cx('h-7 rounded-md px-2.5 text-xs transition', sens === m ? 'bg-obsidian-600 text-ink-100' : 'text-ink-400 hover:text-ink-200')}>
                {t(`sens.${m}`)}
              </button>
            ))}
          </div>
          <button onClick={onLab} data-testid="hf-open" className="inline-flex h-9 items-center gap-2 rounded-lg border border-line px-3 text-xs text-ink-300 transition hover:border-ink-500 hover:text-ink-100">
            <Icon name="layers" className="h-3.5 w-3.5" /><span className="hidden sm:inline">{t('ui.lab')}</span>
          </button>
          <button onClick={onSettings} title={t('mode.heuristicHint')} data-testid="mode-badge" className="hidden h-9 items-center gap-1.5 rounded-lg px-2 text-xs text-ink-400 transition hover:text-ink-100 lg:inline-flex">
            <span className={cx('h-1.5 w-1.5 rounded-full', hybrid ? 'bg-real' : 'bg-ink-500')} />
            {hybrid ? t('mode.hybrid') : t('mode.heuristic')}
          </button>
          <button onClick={onSettings} className="grid h-9 w-9 place-items-center rounded-lg border border-line text-ink-400 transition hover:text-ink-100" aria-label={t('mode.settings')}><Icon name="gear" /></button>
          <button onClick={() => setLang(lang === 'en' ? 'he' : 'en')} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-line px-3 text-xs text-ink-300 transition hover:text-ink-100" data-testid="lang-toggle">
            {t('lang.switch')}
          </button>
        </div>
      </div>
    </header>
  );
}

/** Wordmark glyph: an aperture split into a real (left) and synthetic (right) half. */
function Mark() {
  return (
    <svg viewBox="0 0 28 28" className="h-7 w-7" aria-hidden>
      <rect x="0.5" y="0.5" width="27" height="27" rx="7" fill="#161920" stroke="#262B36" />
      <circle cx="14" cy="14" r="7.5" fill="none" stroke="#3B82F6" strokeWidth="1.6" />
      <path d="M14 6.5v15" stroke="#F3F4F6" strokeWidth="1.6" />
      <circle cx="14" cy="14" r="2" fill="#F3F4F6" />
    </svg>
  );
}
