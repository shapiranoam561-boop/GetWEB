import { useState } from 'react';
import { useT } from '../i18n';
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
      className={cx('flex min-h-[440px] cursor-pointer flex-col items-center justify-center gap-3 rounded-xl border border-dashed px-6 py-16 text-center transition',
        over ? 'border-signal bg-signal-soft' : 'border-line bg-obsidian-850 hover:border-ink-500')}
    >
      <Icon name="upload" className="h-6 w-6 text-signal" />
      <h1 className="text-xl font-semibold tracking-tight text-ink-100">{t('app.title')}</h1>
      <p className="max-w-md text-sm leading-relaxed text-ink-400">{t('drop.hint')}</p>
      <span className="mt-1 rounded-lg bg-signal px-4 py-2 text-sm font-medium text-white">{t('drop.browse')}</span>
    </div>
  );
}
