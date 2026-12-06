import { useT } from '../i18n';

export function Progress({ name, stage, pct }: { name: string; stage: string; pct: number }) {
  const { t } = useT();
  return (
    <div className="mx-auto max-w-xl rounded-xl border border-line bg-obsidian-850 p-8" role="status" aria-live="polite" data-testid="progress">
      <p className="text-xs text-ink-400">{t('drop.analyzing')}</p>
      <p className="mt-1 truncate text-base font-medium text-ink-100">{name}</p>
      <div className="mt-5 h-1 overflow-hidden rounded-full bg-obsidian-600">
        <div className="h-full rounded-full bg-signal transition-all duration-300" style={{ width: `${Math.max(3, pct)}%` }} />
      </div>
      <p className="mt-3 text-[13px] text-ink-400">{t(stage)} <span className="font-mono text-ink-500">· {Math.round(pct)}%</span></p>
    </div>
  );
}
