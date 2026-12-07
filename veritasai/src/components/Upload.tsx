import { useState } from 'react';
import { useT } from '../i18n';
import { GROUPS } from '../lib/signs';
import { GroupBadge } from './Report';
import { Icon, cx } from './ui';

/** Large empty-state drop target; the real <input> lives in App. */
export function Dropzone({ onPick, onFiles }: { onPick: () => void; onFiles: (f: File[]) => void }) {
  const { t } = useT();
  const [over, setOver] = useState(false);
  return (
    <div
      onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); onFiles(Array.from(e.dataTransfer.files)); }}
      onClick={onPick} role="button" tabIndex={0} data-testid="dropzone"
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && onPick()}
      className={cx('group relative flex min-h-[440px] cursor-pointer flex-col items-center justify-center gap-4 overflow-hidden rounded-2xl border-2 border-dashed px-6 py-14 text-center shadow-card transition',
        over ? 'border-teal bg-teal-soft' : 'border-obsidian-500 bg-white hover:border-teal/60')}
    >
      <div className="vx-dots pointer-events-none absolute inset-0 opacity-60" />
      <span className="relative grid h-16 w-16 place-items-center rounded-2xl bg-teal-soft text-teal-dark transition group-hover:scale-105">
        <Icon name="upload" className="h-7 w-7" strokeWidth={2} />
      </span>
      <div className="relative">
        <p className="text-lg font-bold tracking-tight text-navy">{t('drop.title')}</p>
        <p className="mx-auto mt-1.5 max-w-md text-sm leading-relaxed text-ink-400">{t('drop.hint')}</p>
      </div>
      <span className="relative mt-1 inline-flex items-center gap-2 rounded-full bg-teal px-5 py-2.5 text-sm font-semibold text-white shadow-[0_8px_20px_rgba(18,159,169,0.3)] transition group-hover:bg-teal-dark">
        <Icon name="upload" className="h-4 w-4" strokeWidth={2} />{t('drop.browse')}
      </span>
      <div className="relative mt-3 flex flex-wrap justify-center gap-2">
        {GROUPS.map((g) => (
          <span key={g} className="inline-flex items-center gap-1.5 rounded-full border border-line bg-white py-1 pe-3 ps-1 text-xs font-medium text-ink-300">
            <GroupBadge g={g} size="sm" />{t(`grp.${g}`)}
          </span>
        ))}
      </div>
    </div>
  );
}
