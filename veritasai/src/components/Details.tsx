import { useT } from '../i18n';
import { bytes, dur } from '../lib/format';
import { providerError } from '../lib/signs';
import type { AnalysisResult } from '../lib/types';
import { Chip, Icon, Panel } from './ui';

export function Details({ r }: { r: AnalysisResult }) {
  const { t } = useT();
  const i = r.info;
  const rows: [string, string][] = [
    [t('info.file'), i.name], [t('info.size'), bytes(i.size)], [t('info.type'), i.mime],
    [t('info.res'), i.width ? `${i.width} × ${i.height}` : '—'],
    ...(i.duration ? [[t('info.dur'), dur(i.duration)] as [string, string]] : []),
    ...(i.frameCount ? [[t('info.frames'), String(i.frameCount)] as [string, string]] : []),
    ...(i.kind !== 'image' ? [[t('info.audio'), i.hasAudio ? `${t('info.yes')}${i.sampleRate ? ` · ${(i.sampleRate / 1000).toFixed(1)} kHz` : ''}${i.channels ? ` · ${i.channels}ch` : ''}` : t('info.no')] as [string, string]] : []),
    [t('info.time'), `${(r.durationMs / 1000).toFixed(2)} s`],
  ];
  return (
    <Panel title={t('info.title')}>
      <dl className="divide-y divide-white/[0.05] text-[12.5px]">
        {rows.map(([k, v]) => <div key={k} className="flex justify-between gap-4 px-5 py-2.5"><dt className="text-ink-400">{k}</dt><dd className="truncate text-end font-mono text-ink-200" title={v}>{v}</dd></div>)}
      </dl>
    </Panel>
  );
}

export function Providers({ r }: { r: AnalysisResult }) {
  const { t } = useT();
  return (
    <Panel title={t('prov.title')}>
      <div className="space-y-2 p-5 text-[12.5px]">
        {r.providers.length === 0 && <p className="text-ink-400">{t('prov.none')}</p>}
        {r.providers.map((p) => (
          <div key={p.providerId} className="flex items-center justify-between gap-3 rounded-lg border border-line px-3 py-2">
            <span className="text-ink-200">{p.providerName}</span>
            {p.ok ? <Chip tone="signal">{t('prov.ok')} {Math.round((p.aiProbability ?? 0) * 100)}%</Chip> : <span title={p.errorDetail} className="max-w-[60%]"><Chip tone="ai" className="max-w-full truncate">{providerError(p, t)}</Chip></span>}
          </div>
        ))}
      </div>
    </Panel>
  );
}

export function Notes({ r }: { r: AnalysisResult }) {
  const { t } = useT();
  if (!r.notes.length) return null;
  return (
    <Panel title={t('notes.title')}>
      <ul className="space-y-2.5 p-5">
        {r.notes.map((n) => <li key={n} className="flex gap-2.5 text-[12.5px] leading-relaxed text-ink-300"><Icon name="alert" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warn" /><span>{t(n)}</span></li>)}
      </ul>
    </Panel>
  );
}
