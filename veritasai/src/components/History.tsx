import { useT } from '../i18n';
import { bytes } from '../lib/format';
import type { AnalysisResult } from '../lib/types';
import { Chip, Icon, Panel, cx } from './ui';

export function History({ items, currentId, onOpen, onClear, onExport }: { items: AnalysisResult[]; currentId?: string; onOpen: (r: AnalysisResult) => void; onClear: () => void; onExport: () => void }) {
  const { t } = useT();
  const tone = { ai: 'ai', authentic: 'real', inconclusive: 'warn' } as const;
  return (
    <Panel id="history" title={`${t('hist.title')}${items.length ? ` · ${items.length}` : ''}`} right={items.length > 0 && (
      <div className="flex gap-1.5">
        <button onClick={onExport} className="inline-flex items-center gap-1 rounded-md border border-white/10 px-2 py-1 text-[11px] text-ink-300 hover:text-ink-100"><Icon name="download" className="h-3 w-3" />{t('action.export')}</button>
        <button onClick={onClear} className="inline-flex items-center gap-1 rounded-md border border-white/10 px-2 py-1 text-[11px] text-ink-300 hover:text-ai"><Icon name="trash" className="h-3 w-3" />{t('hist.clear')}</button>
      </div>)}>
      {items.length === 0 ? <p className="px-5 py-8 text-center text-sm text-ink-500">{t('hist.empty')}</p> : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-start text-[12.5px]" data-testid="history">
            <tbody className="divide-y divide-white/[0.05]">
              {items.map((r) => {
                const thumb = r.frames[Math.floor(r.frames.length / 2)]?.url;
                const match = r.sampleOf ? (r.sampleOf.expected === 'ai' ? r.verdict === 'ai' : r.verdict === 'authentic') : undefined;
                const wrong = r.sampleOf && ((r.sampleOf.expected === 'ai' && r.verdict === 'authentic') || (r.sampleOf.expected === 'authentic' && r.verdict === 'ai'));
                return (
                  <tr key={r.id} onClick={() => onOpen(r)} className={cx('cursor-pointer transition hover:bg-white/[0.04]', r.id === currentId && 'bg-signal/[0.06]')} data-verdict={r.verdict}>
                    <td className="w-14 py-2.5 ps-5">
                      <span className="grid h-10 w-10 place-items-center overflow-hidden rounded-md border border-white/10 bg-obsidian-800 text-ink-500">
                        {thumb ? <img src={thumb} alt="" className="h-full w-full object-cover" /> : <Icon name="audio" />}
                      </span>
                    </td>
                    <td className="max-w-[220px] px-3"><div className="truncate font-medium text-ink-100">{r.info.name}</div><div className="text-[11px] text-ink-500">{t(`kind.${r.info.kind}`)} · {bytes(r.info.size)}</div></td>
                    <td className="px-3"><Chip tone={tone[r.verdict]}>{t(`verdict.${r.verdict}`).split(' —')[0]}</Chip></td>
                    <td className="w-48 px-3">
                      <div className="flex items-center gap-2">
                        <div className="flex h-2 flex-1 overflow-hidden rounded-full bg-white/10"><div className="bg-ai" style={{ width: `${r.aiPercent}%` }} /><div className="flex-1 bg-real/70" /></div>
                        <span className="w-20 text-end font-mono text-[11px] text-ink-300">{r.aiPercent}/{r.realPercent}</span>
                      </div>
                    </td>
                    <td className="px-3 pe-5 text-end text-[11px]">
                      {match === undefined ? <span className="text-ink-500">—</span> : match ? <span className="text-real">✓ {t('hist.match')}</span> : wrong ? <span className="text-ai">✗ {t('hist.mismatch')}</span> : <span className="text-warn">≈ {t('verdict.inconclusive').split(' —')[0]}</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}
