import { useT } from '../i18n';
import type { Sensitivity } from '../lib/types';
import { Icon, cx } from './ui';

interface Props { hybrid: boolean; busy: boolean; sens: Sensitivity; onSettings: () => void; onHome: () => void; onSens: (s: Sensitivity) => void; onLab: () => void }

/** Deep-navy brand bar: wordmark, sensitivity pills (teal when active), Lab, engine mode, settings and language. */
export function Header({ hybrid, busy, sens, onSettings, onHome, onSens, onLab }: Props) {
  const { t, lang, setLang } = useT();
  const ghost = 'inline-flex h-9 items-center gap-2 rounded-full border border-white/15 px-3.5 text-xs font-medium text-white/85 transition hover:border-white/40 hover:bg-white/10 hover:text-white';
  return (
    <header className="sticky top-0 z-30 bg-navy text-white shadow-[0_6px_20px_rgba(22,36,82,0.18)]">
      <div className="mx-auto flex h-16 max-w-[1240px] items-center gap-4 px-5">
        <button onClick={onHome} className="flex items-center gap-2.5 text-start" aria-label="VeritasAI home">
          <Mark />
          <span className="leading-none">
            <span className="block text-[17px] font-extrabold tracking-tight">Veritas<span className="text-teal">AI</span></span>
            <span className="mt-1 hidden text-[10.5px] font-medium uppercase tracking-[0.16em] text-white/55 md:block">Forensic Scanner</span>
          </span>
        </button>

        <div className="ms-auto flex items-center gap-2">
          <SensToggle sens={sens} onSens={onSens} busy={busy} className="hidden sm:inline-flex" testid="sensitivity" />
          <button onClick={onLab} data-testid="hf-open" className={ghost}>
            <Icon name="layers" className="h-3.5 w-3.5 text-gold" /><span className="hidden sm:inline">{t('ui.lab')}</span>
          </button>
          <button onClick={onSettings} title={t('mode.heuristicHint')} data-testid="mode-badge" className="hidden h-9 items-center gap-1.5 rounded-full px-2 text-xs text-white/70 transition hover:text-white lg:inline-flex">
            <span className={cx('h-2 w-2 rounded-full', hybrid ? 'bg-real' : 'bg-gold')} />
            {hybrid ? t('mode.hybrid') : t('mode.heuristic')}
          </button>
          <button onClick={onSettings} className="grid h-9 w-9 place-items-center rounded-full border border-white/15 text-white/80 transition hover:bg-white/10 hover:text-white" aria-label={t('mode.settings')} data-testid="settings-btn"><Icon name="gear" /></button>
          <button onClick={() => setLang(lang === 'en' ? 'he' : 'en')} className={ghost} data-testid="lang-toggle" lang={lang === 'en' ? 'he' : 'en'} aria-label={t('lang.aria')}>
            {t('lang.switch')}
          </button>
        </div>
      </div>
      {/* Phones: the sensitivity switch gets its own row instead of disappearing. */}
      <div className="flex items-center justify-between gap-3 border-t border-white/10 px-5 py-2 sm:hidden">
        <span className="text-[11px] font-medium text-white/75">{t('sens.label')}</span>
        <SensToggle sens={sens} onSens={onSens} busy={busy} className="inline-flex" testid="sensitivity-mobile" short />
      </div>
    </header>
  );
}

function SensToggle({ sens, onSens, busy, className, testid, short }: { sens: Sensitivity; onSens: (s: Sensitivity) => void; busy: boolean; className: string; testid: string; short?: boolean }) {
  const { t } = useT();
  return (
    <div className={cx('h-9 items-center rounded-full bg-white/10 p-1', className)} role="radiogroup" aria-label={t('sens.label')} data-testid={testid}>
      {(['balanced', 'strict'] as const).map((m) => (
        <button key={m} role="radio" aria-checked={sens === m} onClick={() => onSens(m)} data-testid={testid === 'sensitivity' ? `sens-${m}` : undefined} disabled={busy} title={t(`sens.${m}Hint`)}
          className={cx('h-7 rounded-full px-3 text-xs font-medium transition disabled:opacity-60', sens === m ? 'bg-teal-dark text-white shadow' : 'text-white/75 hover:text-white')}>
          {t(short ? `sens.${m}Short` : `sens.${m}`)}
        </button>
      ))}
    </div>
  );
}

/** Wordmark glyph: an aperture split into a real (white) and synthetic (teal) half. */
function Mark() {
  return (
    <svg viewBox="0 0 32 32" className="h-9 w-9" aria-hidden>
      <rect width="32" height="32" rx="10" fill="#129FA9" />
      <circle cx="16" cy="16" r="8" fill="none" stroke="#fff" strokeWidth="2" />
      <path d="M16 8a8 8 0 010 16z" fill="#fff" />
      <circle cx="24.5" cy="7.5" r="2.5" fill="#F5A623" />
    </svg>
  );
}
