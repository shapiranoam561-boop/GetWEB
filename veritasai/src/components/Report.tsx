import { useEffect, useMemo, useRef, useState } from 'react';
import { useT } from '../i18n';
import { signsFor, STAGES, type Sign } from '../lib/signs';
import type { AnalysisResult, MediaKind, Sensitivity } from '../lib/types';
import { Icon, cx } from './ui';

const shell = 'rounded-xl border border-line bg-obsidian-850';

/** Idle state: what the scan will look at, so the user knows what "Run" does before pressing it. */
export function ReadyPanel({ kind, sens }: { kind: MediaKind | null; sens: Sensitivity }) {
  const { t } = useT();
  return (
    <section className={cx(shell, 'p-6')} data-testid="ready">
      <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-ink-500">{t('ui.checks')}</p>
      <p className="mt-3 text-[15px] leading-relaxed text-ink-200">{kind ? t(`ui.checklist.${kind}`) : t('ui.loadHint')}</p>
      <div className="mt-6 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line text-xs">
        {(kind ? STAGES[kind] : STAGES.image).slice(0, 6).map((s) => (
          <div key={s} className="flex items-center gap-2 bg-obsidian-850 px-3 py-2.5 text-ink-400"><span className="h-1 w-1 rounded-full bg-ink-500" />{t(s)}</div>
        ))}
      </div>
      <p className="mt-5 text-xs text-ink-500">{t('sens.label')}: <span className="text-ink-300">{t(`sens.${sens}`)}</span></p>
    </section>
  );
}

/** Live stage list. Stages before the reported one are done; the reported one is active. */
export function ScanPanel({ kind, stage, pct }: { kind: MediaKind; stage: string; pct: number }) {
  const { t } = useT();
  const list = STAGES[kind];
  const at = Math.max(0, list.indexOf(stage));
  return (
    <section className={cx(shell, 'p-6')} data-testid="scan-panel" aria-live="polite">
      <div className="flex items-baseline justify-between">
        <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-ink-500">{t('ui.scanning')}</p>
        <span className="tnum font-mono text-sm text-ink-200">{Math.round(pct)}%</span>
      </div>
      <div className="mt-3 h-1 overflow-hidden rounded-full bg-obsidian-600"><div className="h-full rounded-full bg-signal transition-[width] duration-300" style={{ width: `${Math.max(2, pct)}%` }} /></div>
      <ol className="mt-5 space-y-1">
        {list.map((s, i) => {
          const state = i < at ? 'done' : i === at ? 'active' : 'todo';
          return (
            <li key={s} className={cx('flex items-center gap-3 rounded-md px-2 py-1.5 text-[13px] transition-colors', state === 'active' && 'bg-obsidian-700')} data-state={state}>
              <span className="grid h-4 w-4 place-items-center">
                {state === 'done' && <Icon name="check" className="h-3.5 w-3.5 text-ink-300" />}
                {state === 'active' && <span className="vx-spin h-3 w-3 rounded-full border border-signal border-t-transparent" />}
                {state === 'todo' && <span className="h-1 w-1 rounded-full bg-ink-500" />}
              </span>
              <span className={state === 'todo' ? 'text-ink-500' : state === 'active' ? 'text-ink-100' : 'text-ink-400'}>{t(s)}</span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function useCountUp(target: number, ms = 650) {
  const [v, setV] = useState(0);
  const raf = useRef(0);
  useEffect(() => {
    const t0 = performance.now();
    const step = (now: number) => {
      const k = Math.min(1, (now - t0) / ms);
      setV(target * (1 - Math.pow(1 - k, 3)));
      if (k < 1) raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf.current);
  }, [target, ms]);
  return v;
}

const VERDICT = {
  ai: { he: 'AI', heSub: 'נוצר בבינה מלאכותית', en: 'AI', enSub: 'AI-generated', tone: 'text-ai', bar: 'bg-ai', icon: 'alert' as const },
  authentic: { he: 'לא AI', heSub: 'מדיה אמיתית', en: 'Not AI', enSub: 'Authentic capture', tone: 'text-real', bar: 'bg-real', icon: 'check' as const },
  inconclusive: { he: 'לא חד־משמעי', heSub: 'נדרשת בדיקה נוספת', en: 'Inconclusive', enSub: 'Needs a second opinion', tone: 'text-ink-200', bar: 'bg-ink-400', icon: 'help' as const },
};
const NOUN: Record<MediaKind, { he: string; en: string }> = { image: { he: 'תמונה אמיתית', en: 'Authentic photo' }, video: { he: 'סרטון אמיתי', en: 'Authentic video' }, audio: { he: 'הקלטה אמיתית', en: 'Authentic recording' } };

export function VerdictPanel({ r }: { r: AnalysisResult }) {
  const { t, lang } = useT();
  const he = lang === 'he';
  const v = VERDICT[r.verdict];
  const sub = r.verdict === 'authentic' ? NOUN[r.info.kind] : { he: v.heSub, en: v.enSub };
  const ai = useCountUp(r.aiPercent), real = useCountUp(r.realPercent);
  const { found, clear } = useMemo(() => signsFor(r, t), [r, t]);
  const [showAll, setShowAll] = useState(false);
  return (
    <section className={cx(shell, 'vx-rise overflow-hidden')} id="verdict" data-testid="verdict">
      <div className="p-6">
        <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-ink-500">{t('ui.verdict')}</p>
        <div data-testid="verdict-badge" data-verdict={r.verdict} className="mt-2">
          <div className={cx('flex items-center gap-3', v.tone)}>
            <Icon name={v.icon} className="h-7 w-7 shrink-0" />
            <span className="text-[40px] font-semibold leading-none tracking-tight">{he ? v.he : v.en}</span>
          </div>
          <p className="mt-2 text-sm text-ink-300">{he ? sub.he : sub.en}</p>
          <p className="mt-0.5 text-xs text-ink-500" dir={he ? 'ltr' : 'rtl'}>{he ? `${v.en} · ${sub.en}` : `${v.he} · ${sub.he}`}</p>
        </div>

        <div className="mt-7" data-testid="split">
          <div className="flex items-end justify-between gap-4">
            <div>
              <div className="tnum font-mono text-[28px] font-semibold leading-none text-ai"><span data-testid="pct-ai" data-value={r.aiPercent.toFixed(1)}>{ai.toFixed(1)}</span>%</div>
              <div className="mt-1.5 text-xs text-ink-400">AI</div>
            </div>
            <div className="text-end">
              <div className="tnum font-mono text-[28px] font-semibold leading-none text-real"><span data-testid="pct-real" data-value={r.realPercent.toFixed(1)}>{real.toFixed(1)}</span>%</div>
              <div className="mt-1.5 text-xs text-ink-400">{he ? 'לא AI' : 'Not AI'}</div>
            </div>
          </div>
          <div className="mt-3 flex h-1.5 overflow-hidden rounded-full bg-obsidian-600">
            <div className="vx-fill bg-ai" style={{ width: `${r.aiPercent}%` }} />
            <div className="vx-fill flex-1 bg-real" style={{ animationDelay: '120ms' }} />
          </div>
          <p className="mt-3 text-xs text-ink-500">{t('verdict.confidence')} <span className="tnum font-mono text-ink-300" data-testid="confidence">{r.confidence}</span>% · {t(`sens.${r.sensitivity}`)}</p>
        </div>
      </div>

      <div className="border-t border-line p-6" data-testid="signs">
        <SignHeader tone="ai" label={found.length ? t('ui.found') : t('ui.noneFound')} count={found.length} />
        {found.length > 0 && <ul className="mt-3 space-y-2" data-testid="signs-found">{found.slice(0, 6).map((s, i) => <SignRow key={s.id} s={s} i={i} />)}</ul>}
        <div className="mt-6"><SignHeader tone="real" label={t('ui.clean')} count={clear.length} /></div>
        {clear.length > 0 && (
          <ul className="mt-3 space-y-2" data-testid="signs-clear">
            {(showAll ? clear : clear.slice(0, 4)).map((s, i) => <SignRow key={s.id} s={s} i={i} />)}
          </ul>
        )}
        {clear.length > 4 && (
          <button onClick={() => setShowAll(!showAll)} className="mt-3 text-xs text-ink-400 hover:text-ink-100">{showAll ? t('ui.hide') : `${t('ui.showMore')} +${clear.length - 4}`}</button>
        )}
      </div>
    </section>
  );
}

function SignHeader({ tone, label, count }: { tone: 'ai' | 'real'; label: string; count: number }) {
  return (
    <div className="flex items-center justify-between">
      <h3 className="flex items-center gap-2 text-[13px] font-medium text-ink-100"><span className={cx('h-2 w-2 rounded-sm', tone === 'ai' ? 'bg-ai' : 'bg-real')} />{label}</h3>
      <span className="tnum font-mono text-xs text-ink-500">{count}</span>
    </div>
  );
}

function SignRow({ s, i }: { s: Sign; i: number }) {
  const { t } = useT();
  return (
    <li className="vx-rise grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 rounded-lg border border-line bg-obsidian-900 px-3 py-2.5" style={{ animationDelay: `${i * 40}ms` }} data-sign={s.id} data-tone={s.tone}>
      <span className={cx('mt-1.5 h-1.5 w-1.5 rounded-full', s.tone === 'ai' ? 'bg-ai' : 'bg-real')} />
      <div className="min-w-0">
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-[13px] leading-snug text-ink-100">{s.text}</span>
          <span className="shrink-0 text-[10.5px] uppercase tracking-[0.08em] text-ink-500">{t(`cat.${s.category}`)}</span>
        </div>
        <p className="mt-0.5 truncate font-mono text-[11px] text-ink-500" title={s.detail} dir="ltr">{s.detail}</p>
      </div>
    </li>
  );
}
