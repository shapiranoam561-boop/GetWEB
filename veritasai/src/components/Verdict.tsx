import { useT } from '../i18n';
import type { AnalysisResult, Pillar } from '../lib/types';
import { Chip, Icon, cx } from './ui';

const ORDER: Pillar[] = ['face', 'audio', 'visual', 'temporal'];
const ICON: Record<Pillar, 'face' | 'audio' | 'image' | 'wave'> = { face: 'face', audio: 'audio', visual: 'image', temporal: 'wave' };

export function PillarBars({ r }: { r: AnalysisResult }) {
  const { t } = useT();
  return (
    <div className="grid gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-2" data-testid="pillars">
      {ORDER.map((p) => {
        const pr = r.pillars[p];
        const na = !pr.applicable;
        const c = pr.aiPercent >= 58 ? 'bg-ai' : pr.aiPercent <= 42 ? 'bg-real' : 'bg-ink-400';
        return (
          <div key={p} className="bg-obsidian-850 p-4" data-pillar={p} data-na={na}>
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-ink-300"><Icon name={ICON[p]} className="h-4 w-4 text-ink-400" /><span className="text-[13px]">{t(`pillar.${p}`)}</span></div>
              {na ? <Chip>{t('pillar.na')}</Chip> : <span className="font-mono text-sm text-ink-100">{pr.aiPercent}%</span>}
            </div>
            <div className="mt-2.5 h-1 overflow-hidden rounded-full bg-obsidian-600">{!na && <div className={cx('h-full rounded-full', c)} style={{ width: `${pr.aiPercent}%` }} />}</div>
            <div className="mt-2 text-[11px] text-ink-500">{na ? t(`pillar.na${p[0].toUpperCase()}${p.slice(1)}`) : `${t('pillar.evidence')} ${Math.round(pr.evidence * 100)}%`}</div>
          </div>
        );
      })}
    </div>
  );
}
