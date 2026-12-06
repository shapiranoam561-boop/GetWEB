import { useMemo, useState } from 'react';
import { useT } from '../i18n';
import { PILLARS } from '../lib/fuse';
import type { AnalysisResult, Pillar, Signal } from '../lib/types';
import { Chip, Icon, Panel, cx } from './ui';

const SEV_TONE = { info: 'neutral', low: 'signal', medium: 'warn', high: 'ai' } as const;

export function Signals({ r, selected, onSelect }: { r: AnalysisResult; selected: Signal | null; onSelect: (s: Signal | null) => void }) {
  const { t } = useT();
  const [pillar, setPillar] = useState<Pillar | 'all'>('all');
  const [showNeutral, setShowNeutral] = useState(true);
  const list = useMemo(() => r.signals
    .filter((s) => s.assessed && s.weight > 0)
    .filter((s) => pillar === 'all' || s.pillar === pillar)
    .filter((s) => showNeutral || s.aiScore > 0.58 || s.aiScore < 0.42)
    .sort((a, b) => Math.abs(b.aiScore - 0.5) * b.weight - Math.abs(a.aiScore - 0.5) * a.weight), [r.signals, pillar, showNeutral]);
  return (
    <Panel title={t('sig.title')} right={
      <label className="flex cursor-pointer items-center gap-2 text-[11px] text-ink-400">
        <input type="checkbox" checked={showNeutral} onChange={(e) => setShowNeutral(e.target.checked)} className="accent-[#6aa8ff]" />{t('sig.showInfo')}
      </label>}>
      <div className="flex flex-wrap gap-1.5 border-b border-white/[0.05] px-5 py-3">
        {(['all', ...PILLARS] as const).map((p) => (
          <button key={p} onClick={() => setPillar(p)} className={cx('rounded-full border px-3 py-1 text-[11px] font-medium transition', pillar === p ? 'border-signal/40 bg-signal/15 text-signal' : 'border-white/10 text-ink-400 hover:text-ink-200')}>
            {p === 'all' ? t('sig.filter.all') : t(`pillar.${p}`)}
          </button>
        ))}
      </div>
      <ul className="divide-y divide-white/[0.05]" data-testid="signal-list">
        {list.length === 0 && <li className="px-5 py-8 text-center text-sm text-ink-500">{t('sig.none')}</li>}
        {list.map((s) => {
          const lean = s.aiScore >= 0.58 ? 'ai' : s.aiScore <= 0.42 ? 'real' : 'neutral';
          const active = selected?.id === s.id;
          return (
            <li key={s.id} data-signal={s.id} className={cx('px-5 py-4 transition', active && 'bg-signal/[0.06]')}>
              <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
                <div className="flex min-w-0 items-center gap-2">
                  <span className={cx('h-2 w-2 shrink-0 rounded-full', lean === 'ai' ? 'bg-ai' : lean === 'real' ? 'bg-real' : 'bg-ink-500')} />
                  <h4 className="text-[13.5px] font-semibold text-ink-100">{t(s.titleKey)}</h4>
                  <Chip tone={SEV_TONE[s.severity]}>{t(`sev.${s.severity}`)}</Chip>
                </div>
                <div className="flex items-center gap-2 text-[11px] text-ink-400">
                  <span className={cx('font-medium', lean === 'ai' ? 'text-ai' : lean === 'real' ? 'text-real' : 'text-ink-400')}>{t(`sig.leans.${lean}`)}</span>
                  <DivergeBar v={s.aiScore} />
                  {s.region && (
                    <button onClick={() => { onSelect(active ? null : s); document.getElementById('evidence')?.scrollIntoView({ behavior: 'smooth', block: 'center' }); }}
                      className={cx('inline-flex items-center gap-1 rounded-md border px-2 py-0.5 transition', active ? 'border-ai/40 bg-ai-soft text-ai' : 'border-white/10 hover:text-ink-100')}>
                      <Icon name="scan" className="h-3 w-3" />{s.region.label ?? 'region'}
                    </button>
                  )}
                </div>
              </div>
              <p className="mt-1.5 font-mono text-[11.5px] text-signal/90">{s.measurement}</p>
              <p className="mt-1 text-[12.5px] leading-relaxed text-ink-400">{t(s.explainKey)}</p>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

function DivergeBar({ v }: { v: number }) {
  const pct = Math.abs(v - 0.5) * 100;
  return (
    <span className="relative inline-block h-1.5 w-16 overflow-hidden rounded-full bg-white/10" title={`${Math.round(v * 100)}% AI-likelihood`}>
      <span className="absolute inset-y-0 start-1/2 w-px bg-white/30" />
      <span className={cx('absolute inset-y-0', v >= 0.5 ? 'start-1/2 bg-ai' : 'end-1/2 bg-real')} style={{ width: `${pct}%` }} />
    </span>
  );
}
