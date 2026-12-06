import { useT } from '../i18n';
import type { AnalysisResult, Pillar } from '../lib/types';
import { Chip, Icon, Panel, cx } from './ui';

const TONE = { ai: 'ai', authentic: 'real', inconclusive: 'warn' } as const;
const COLOR = { ai: '#ff5a6e', authentic: '#34d6a0', inconclusive: '#f5b94a' } as const;

export function VerdictCard({ r }: { r: AnalysisResult }) {
  const { t } = useT();
  const tone = TONE[r.verdict];
  const R = 70, C = 2 * Math.PI * R;
  const lowConf = r.confidence < 35;
  return (
    <Panel className="relative overflow-hidden" id="verdict">
      <div className={cx('pointer-events-none absolute -top-24 start-1/2 h-56 w-[70%] -translate-x-1/2 rounded-full blur-3xl opacity-25', tone === 'ai' ? 'bg-ai' : tone === 'real' ? 'bg-real' : 'bg-warn')} />
      <div className="relative grid gap-8 p-6 md:grid-cols-[auto_1fr] md:p-8">
        <div className="mx-auto grid place-items-center">
          <svg width="180" height="180" viewBox="0 0 180 180" role="img" aria-label={`${r.aiPercent}% AI`}>
            <circle cx="90" cy="90" r={R} fill="none" stroke="rgba(52,214,160,.35)" strokeWidth="12" />
            <circle cx="90" cy="90" r={R} fill="none" stroke="#ff5a6e" strokeWidth="12" strokeLinecap="butt" strokeDasharray={`${(r.aiPercent / 100) * C} ${C}`} transform="rotate(-90 90 90)" style={{ transition: 'stroke-dasharray .9s cubic-bezier(.16,1,.3,1)' }} />
            <text x="90" y="88" textAnchor="middle" className="fill-ink-100" style={{ fontSize: 40, fontWeight: 700, letterSpacing: '-0.03em' }} data-testid="ai-percent">{r.aiPercent}%</text>
            <text x="90" y="110" textAnchor="middle" className="fill-ink-400" style={{ fontSize: 11, letterSpacing: '0.14em', textTransform: 'uppercase' }}>{t('verdict.aiShort')}</text>
          </svg>
        </div>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <span data-testid="verdict-badge" data-verdict={r.verdict} className={cx('inline-flex items-center gap-2 rounded-xl border px-4 py-2 text-base font-semibold sm:text-lg',
              tone === 'ai' && 'border-ai/40 bg-ai-soft text-ai', tone === 'real' && 'border-real/40 bg-real-soft text-real', tone === 'warn' && 'border-warn/40 bg-warn-soft text-warn')}>
              <Icon name={r.verdict === 'ai' ? 'alert' : r.verdict === 'authentic' ? 'check' : 'help'} className="h-5 w-5" />
              {t(`verdict.${r.verdict}`)}
            </span>
            <Chip tone={r.mode === 'heuristic' ? 'warn' : 'real'}>{r.mode === 'heuristic' ? t('mode.heuristic') : t('mode.hybrid')}</Chip>
            <Chip>{t(`kind.${r.info.kind}`)}</Chip>
          </div>

          <div className="mt-6" data-testid="split">
            <div className="mb-2 flex items-end justify-between text-sm">
              <div><span className="font-mono text-2xl font-semibold text-ai" data-testid="pct-ai">{r.aiPercent}</span><span className="text-ai">%</span><span className="ms-2 text-xs text-ink-400">{t('verdict.pctAi')}</span></div>
              <div className="text-end"><span className="me-2 text-xs text-ink-400">{t('verdict.pctReal')}</span><span className="font-mono text-2xl font-semibold text-real" data-testid="pct-real">{r.realPercent}</span><span className="text-real">%</span></div>
            </div>
            <div className="flex h-3 overflow-hidden rounded-full bg-white/5">
              <div className="h-full bg-gradient-to-r from-ai to-ai/70 transition-all duration-700" style={{ width: `${r.aiPercent}%` }} />
              <div className="h-full flex-1 bg-gradient-to-r from-real/70 to-real" />
            </div>
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-x-8 gap-y-3 text-sm">
            <div>
              <div className="text-[11px] uppercase tracking-[0.14em] text-ink-400">{t('verdict.confidence')}</div>
              <div className="mt-1 flex items-center gap-2.5">
                <div className="h-1.5 w-36 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full" style={{ width: `${r.confidence}%`, background: COLOR[r.verdict] }} /></div>
                <span className="font-mono text-ink-100" data-testid="confidence">{r.confidence}%</span>
                {lowConf && <Chip tone="warn">low</Chip>}
              </div>
            </div>
          </div>
          {r.sampleOf && (
            <p className="mt-5 text-xs text-ink-400">
              {t('samples.expected')}: <b className={r.sampleOf.expected === 'ai' ? 'text-ai' : 'text-real'}>{r.sampleOf.expected === 'ai' ? t('verdict.aiShort') : t('verdict.realShort')}</b> · {r.sampleOf.label}
            </p>
          )}
        </div>
      </div>
    </Panel>
  );
}

const ORDER: Pillar[] = ['face', 'audio', 'visual', 'temporal'];
const ICON: Record<Pillar, 'face' | 'audio' | 'image' | 'wave'> = { face: 'face', audio: 'audio', visual: 'image', temporal: 'wave' };

export function PillarBars({ r }: { r: AnalysisResult }) {
  const { t } = useT();
  return (
    <Panel title={`${t('verdict.pctAi')} · ${t('sig.filter.all')}`}>
      <div className="grid gap-px overflow-hidden rounded-b-2xl bg-white/[0.05] sm:grid-cols-2" data-testid="pillars">
        {ORDER.map((p) => {
          const pr = r.pillars[p];
          const na = !pr.applicable;
          const c = pr.aiPercent >= 58 ? 'bg-ai' : pr.aiPercent <= 42 ? 'bg-real' : 'bg-warn';
          return (
            <div key={p} className="bg-obsidian-850/95 p-5" data-pillar={p} data-na={na}>
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 text-ink-200"><Icon name={ICON[p]} className="h-4 w-4 text-signal" /><span className="text-[13px] font-medium">{t(`pillar.${p}`)}</span></div>
                {na ? <Chip>{t('pillar.na')}</Chip> : <span className="font-mono text-lg font-semibold text-ink-100">{pr.aiPercent}<span className="text-sm text-ink-400">%</span></span>}
              </div>
              <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/[0.06]">
                {!na && <div className={cx('h-full rounded-full transition-all duration-700', c)} style={{ width: `${pr.aiPercent}%` }} />}
              </div>
              <div className="mt-2 flex items-center justify-between text-[11px] text-ink-500">
                {na ? <span>{t(`pillar.na${p[0].toUpperCase()}${p.slice(1)}`)}</span> : <span>{t('pillar.evidence')} {Math.round(pr.evidence * 100)}%</span>}
                {!na && <span className="font-mono">{100 - pr.aiPercent}% {t('verdict.realShort')}</span>}
              </div>
            </div>
          );
        })}
      </div>
    </Panel>
  );
}
