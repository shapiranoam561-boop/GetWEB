import type { ReactNode } from 'react';

export const cx = (...c: (string | false | undefined | null)[]) => c.filter(Boolean).join(' ');

export function Panel({ children, className, title, right, id }: { children: ReactNode; className?: string; title?: ReactNode; right?: ReactNode; id?: string }) {
  return (
    <section id={id} className={cx('rounded-2xl border border-line bg-obsidian-850 shadow-card', className)}>
      {(title || right) && (
        <header className="flex items-center justify-between gap-3 border-b border-line px-5 py-3">
          <h3 className="text-xs font-medium text-ink-400">{title}</h3>
          {right}
        </header>
      )}
      {children}
    </section>
  );
}

export function Chip({ children, tone = 'neutral', className }: { children: ReactNode; tone?: 'neutral' | 'ai' | 'real' | 'warn' | 'signal'; className?: string }) {
  const tones = {
    neutral: 'border-line text-ink-400',
    ai: 'border-ai/30 bg-ai-soft text-ai',
    real: 'border-real/30 bg-real-soft text-real',
    warn: 'border-line text-ink-400',
    signal: 'border-signal/30 bg-signal-soft text-signal',
  };
  return <span className={cx('inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-medium', tones[tone], className)}>{children}</span>;
}

type IconName = 'shield' | 'image' | 'video' | 'audio' | 'face' | 'wave' | 'layers' | 'upload' | 'gear' | 'x' | 'alert' | 'check' | 'help' | 'scan' | 'globe' | 'trash' | 'download' | 'eye' | 'play' | 'spark' | 'tag' | 'sun' | 'search';
const P: Record<IconName, string> = {
  shield: 'M12 3l7 3v5c0 5-3 8.5-7 10-4-1.5-7-5-7-10V6z M9 12l2 2 4-4',
  image: 'M4 5h16v14H4z M4 16l5-5 4 4 3-3 4 4 M9 9.5h.01',
  video: 'M3 6h12v12H3z M15 10l6-3v10l-6-3',
  audio: 'M4 10v4 M8 7v10 M12 4v16 M16 8v8 M20 11v2',
  face: 'M12 3a9 9 0 100 18 9 9 0 000-18z M9 10v1 M15 10v1 M9 15c1.5 1.5 4.5 1.5 6 0',
  wave: 'M3 12h3l2-6 4 12 3-9 2 3h4',
  layers: 'M12 3l9 5-9 5-9-5z M3 13l9 5 9-5',
  upload: 'M12 16V4 M7 9l5-5 5 5 M5 20h14',
  gear: 'M12 15a3 3 0 100-6 3 3 0 000 6z M19 12l2-1-1-3-2 .5-1.5-1.5.5-2-3-1-1 2h-2l-1-2-3 1 .5 2L6 8.5 4 8l-1 3 2 1v1l-2 1 1 3 2-.5L7.5 18l-.5 2 3 1 1-2h2l1 2 3-1-.5-2 1.5-1.5 2 .5 1-3-2-1z',
  x: 'M6 6l12 12 M18 6L6 18',
  alert: 'M12 4l9 16H3z M12 10v4 M12 17h.01',
  check: 'M5 12l5 5 9-10',
  help: 'M12 3a9 9 0 100 18 9 9 0 000-18z M9.5 9.5a2.5 2.5 0 115 0c0 1.5-2.5 2-2.5 3.5 M12 17h.01',
  scan: 'M4 8V5a1 1 0 011-1h3 M16 4h3a1 1 0 011 1v3 M20 16v3a1 1 0 01-1 1h-3 M8 20H5a1 1 0 01-1-1v-3 M4 12h16',
  globe: 'M12 3a9 9 0 100 18 9 9 0 000-18z M3 12h18 M12 3c3 3 3 15 0 18 M12 3c-3 3-3 15 0 18',
  trash: 'M5 7h14 M9 7V4h6v3 M7 7l1 13h8l1-13',
  download: 'M12 4v12 M7 11l5 5 5-5 M5 20h14',
  eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z M12 15a3 3 0 100-6 3 3 0 000 6z',
  play: 'M8 5l11 7-11 7z',
  spark: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z M19 3v4 M17 5h4 M5 17v4 M3 19h4',
  tag: 'M3 12V4h8l10 10-8 8z M7.5 7.5h.01',
  sun: 'M12 16a4 4 0 100-8 4 4 0 000 8z M12 2v2 M12 20v2 M4.9 4.9l1.4 1.4 M17.7 17.7l1.4 1.4 M2 12h2 M20 12h2 M4.9 19.1l1.4-1.4 M17.7 6.3l1.4-1.4',
  search: 'M11 18a7 7 0 100-14 7 7 0 000 14z M20 20l-4-4',
};
export function Icon({ name, className = 'h-4 w-4', strokeWidth = 1.7 }: { name: IconName; className?: string; strokeWidth?: number }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={P[name]} />
    </svg>
  );
}
