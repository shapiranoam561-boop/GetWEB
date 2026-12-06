import { useT } from '../i18n';
import { Icon } from './ui';

export function Progress({ name, stage, pct }: { name: string; stage: string; pct: number }) {
  const { t } = useT();
  return (
    <div className="mx-auto max-w-2xl rounded-3xl border border-white/10 bg-white/[0.03] p-8 text-center" role="status" aria-live="polite" data-testid="progress">
      <div className="relative mx-auto mb-6 grid h-20 w-20 place-items-center overflow-hidden rounded-2xl border border-signal/30 bg-signal/10 text-signal">
        <Icon name="scan" className="h-9 w-9" />
        <span className="absolute inset-x-0 h-8 animate-scan bg-gradient-to-b from-transparent via-signal/40 to-transparent" />
      </div>
      <p className="text-xs uppercase tracking-[0.18em] text-ink-400">{t('drop.analyzing')}</p>
      <p className="mt-1 truncate text-lg font-semibold text-ink-100">{name}</p>
      <div className="mx-auto mt-6 h-1.5 max-w-md overflow-hidden rounded-full bg-white/10">
        <div className="h-full rounded-full bg-gradient-to-r from-signal to-real transition-all duration-300" style={{ width: `${Math.max(3, pct)}%` }} />
      </div>
      <p className="mt-3 text-sm text-ink-300">{t(stage)} <span className="font-mono text-ink-500">· {Math.round(pct)}%</span></p>
    </div>
  );
}
