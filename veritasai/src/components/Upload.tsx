import { useRef, useState } from 'react';
import { useT } from '../i18n';
import { ACCEPT } from '../lib/engine';
import { SAMPLES, type Sample } from '../lib/samples';
import { Chip, Icon, Panel, cx } from './ui';

export function Upload({ onFiles, onSample, disabled }: { onFiles: (f: File[]) => void; onSample: (s: Sample) => void; disabled: boolean }) {
  const { t, lang } = useT();
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const base = import.meta.env.BASE_URL;
  const group = (exp: 'ai' | 'authentic') => SAMPLES.filter((s) => s.expected === exp);
  return (
    <div className="space-y-8">
      <div
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); if (!disabled) onFiles(Array.from(e.dataTransfer.files)); }}
        onClick={() => !disabled && input.current?.click()}
        role="button" tabIndex={0} data-testid="dropzone"
        onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && input.current?.click()}
        className={cx('group relative cursor-pointer overflow-hidden rounded-3xl border border-dashed p-10 text-center transition sm:p-14',
          over ? 'border-signal bg-signal/10' : 'border-white/15 bg-white/[0.025] hover:border-signal/50 hover:bg-white/[0.04]', disabled && 'pointer-events-none opacity-60')}
      >
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(60%_80%_at_50%_0%,rgba(106,168,255,.13),transparent_70%)]" />
        <div className="relative mx-auto flex max-w-xl flex-col items-center gap-4">
          <span className="grid h-14 w-14 place-items-center rounded-2xl border border-signal/30 bg-signal/10 text-signal transition group-hover:scale-105"><Icon name="upload" className="h-6 w-6" /></span>
          <h2 className="text-xl font-semibold text-ink-100">{t('drop.title')}</h2>
          <p className="text-sm leading-relaxed text-ink-400">{t('drop.hint')}</p>
          <div className="flex items-center gap-2 text-ink-400"><Icon name="image" /><Icon name="video" /><Icon name="audio" /></div>
          <button type="button" className="rounded-full bg-signal px-5 py-2 text-sm font-semibold text-obsidian-950 transition hover:brightness-110">{t('drop.browse')}</button>
        </div>
        <input ref={input} type="file" accept={ACCEPT} multiple hidden data-testid="file-input" onChange={(e) => { const f = Array.from(e.target.files ?? []); e.target.value = ''; if (f.length) onFiles(f); }} />
      </div>

      <Panel title={t('samples.title')} right={<span className="hidden text-xs text-ink-500 sm:block">{t('samples.sub')}</span>}>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-6 p-5 lg:grid-cols-2">
          {(['ai', 'authentic'] as const).map((g) => (
            <div key={g} className="min-w-0">
              <div className="mb-3 flex items-center gap-2">
                <span className={cx('h-2 w-2 rounded-full', g === 'ai' ? 'bg-ai' : 'bg-real')} />
                <h4 className="text-sm font-semibold text-ink-200">{t(g === 'ai' ? 'samples.ai' : 'samples.real')}</h4>
              </div>
              <div className="grid grid-cols-[minmax(0,1fr)] gap-2.5">
                {group(g).map((s) => (
                  <button key={s.id} disabled={disabled} onClick={() => onSample(s)} data-testid={`sample-${s.id}`}
                    className="group/s flex items-center gap-3 rounded-xl border border-white/[0.07] bg-white/[0.025] p-2.5 text-start transition hover:border-white/20 hover:bg-white/[0.06] disabled:opacity-50">
                    <span className="relative grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-lg border border-white/10 bg-obsidian-800 text-ink-400">
                      {s.kind === 'image' && <img src={`${base}samples/${s.file}`} alt="" className="h-full w-full object-cover" loading="lazy" />}
                      {s.kind === 'video' && <video src={`${base}samples/${s.file}#t=0.5`} className="h-full w-full object-cover" muted preload="metadata" />}
                      {s.kind === 'audio' && <Icon name="audio" className="h-6 w-6" />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-1.5">
                        <span className="truncate text-[13px] font-medium text-ink-100">{s.title[lang]}</span>
                      </span>
                      <span className="mt-0.5 line-clamp-2 block text-[11.5px] leading-snug text-ink-400">{s.desc[lang]}</span>
                      <span className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        <Chip>{t(`kind.${s.kind}`)}</Chip>
                        <Chip tone={g === 'ai' ? 'ai' : 'real'}>{t('samples.expected')}: {g === 'ai' ? t('verdict.aiShort') : t('verdict.realShort')}</Chip>
                        {s.fixture && <Chip tone="warn">fixture</Chip>}
                      </span>
                    </span>
                    <Icon name="play" className="h-4 w-4 shrink-0 text-ink-500 transition group-hover/s:text-signal rtl:rotate-180" />
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </Panel>
    </div>
  );
}
