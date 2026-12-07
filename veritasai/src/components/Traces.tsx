import { useT } from '../i18n';
import type { AnalysisResult } from '../lib/types';
import { Panel } from './ui';

function Spark({ label, values }: { label: string; values: number[] }) {
  const W = 300, H = 56;
  const lo = Math.min(...values), hi = Math.max(...values);
  const span = hi - lo || 1;
  const pts = values.map((v, i) => `${(i / Math.max(1, values.length - 1)) * W},${H - 4 - ((v - lo) / span) * (H - 8)}`).join(' ');
  return (
    <div className="rounded-2xl border border-line bg-obsidian-850 shadow-card p-3">
      <div className="mb-1 flex items-center justify-between text-[11px]"><span className="font-medium text-ink-300">{label}</span><span className="font-mono text-ink-500">{lo.toFixed(2)} – {hi.toFixed(2)}</span></div>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-14 w-full" preserveAspectRatio="none" role="img" aria-label={label}>
        <polyline points={pts} fill="none" stroke="#129FA9" strokeWidth="1.6" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
      </svg>
    </div>
  );
}

export function Traces({ r }: { r: AnalysisResult }) {
  const { t } = useT();
  const s = (r.series ?? []).filter((x) => x.values.length > 2);
  if (!s.length) return null;
  return (
    <Panel title={t('chart.title')}>
      <div className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-3" data-testid="traces">{s.map((x) => <Spark key={x.label} {...x} />)}</div>
    </Panel>
  );
}
