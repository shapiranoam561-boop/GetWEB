import { useT } from '../i18n';
import { Chip, Icon, cx } from './ui';

export function Header({ hybrid, onSettings, onHome, busy }: { hybrid: boolean; onSettings: () => void; onHome: () => void; busy: boolean }) {
  const { t, lang, setLang } = useT();
  return (
    <header className="sticky top-0 z-30 border-b border-white/[0.06] bg-obsidian-950/75 backdrop-blur-xl">
      <div className="mx-auto flex max-w-[1320px] items-center justify-between gap-4 px-5 py-3">
        <button onClick={onHome} className="group flex items-center gap-3 text-start" aria-label="VeritasAI home">
          <span className="relative grid h-9 w-9 place-items-center rounded-xl border border-signal/30 bg-gradient-to-br from-signal/20 to-real/10 text-signal shadow-[0_0_24px_-6px_rgba(106,168,255,.6)]">
            <Icon name="shield" className="h-5 w-5" />
          </span>
          <span className="leading-tight">
            <span className="block text-[17px] font-semibold tracking-tight text-ink-100">Veritas<span className="text-signal">AI</span></span>
            <span className="block text-[10.5px] uppercase tracking-[0.2em] text-ink-400">{t('app.tagline')}</span>
          </span>
        </button>
        <div className="flex items-center gap-2.5">
          <button onClick={onSettings} title={t('mode.heuristicHint')} className={cx('hidden items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium transition sm:inline-flex', hybrid ? 'border-real/30 bg-real-soft text-real hover:bg-real/20' : 'border-warn/30 bg-warn-soft text-warn hover:bg-warn/20')} data-testid="mode-badge">
            <span className={cx('h-1.5 w-1.5 rounded-full', hybrid ? 'bg-real' : 'bg-warn', busy && 'animate-pulse')} />
            {hybrid ? t('mode.hybrid') : t('mode.heuristic')}
          </button>
          <button onClick={onSettings} className="rounded-full border border-white/10 bg-white/[0.04] p-2 text-ink-300 transition hover:bg-white/10 hover:text-ink-100" aria-label={t('mode.settings')}>
            <Icon name="gear" />
          </button>
          <button onClick={() => setLang(lang === 'en' ? 'he' : 'en')} className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-ink-200 transition hover:bg-white/10" data-testid="lang-toggle">
            <Icon name="globe" className="h-3.5 w-3.5" />{t('lang.switch')}
          </button>
        </div>
      </div>
      <div className={cx('sm:hidden px-5 pb-2')}>
        <Chip tone={hybrid ? 'real' : 'warn'}>{hybrid ? t('mode.hybrid') : t('mode.heuristic')}</Chip>
      </div>
    </header>
  );
}
