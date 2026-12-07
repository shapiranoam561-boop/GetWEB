import { useEffect, useMemo, useRef, useState } from 'react';
import { useT } from '../i18n';
import { breakdown, groupOf, GROUPS, signsFor, STAGES, type Sign, type SignGroup } from '../lib/signs';
import type { AnalysisResult, MediaKind, Sensitivity } from '../lib/types';
import { Icon, cx } from './ui';

const card = 'rounded-2xl border border-line bg-white shadow-card';
const kicker = 'text-[11px] font-semibold uppercase tracking-[0.14em] text-teal-dark rtl:text-xs rtl:tracking-normal';

/** Icon badge per evidence group: a rounded tile with a glyph, used in chips, breakdown rows and sign cards. */
const GROUP_ICON: Record<SignGroup, Parameters<typeof Icon>[0]['name']> = {
  signatures: 'spark', face: 'face', voice: 'audio', meta: 'tag', lighting: 'sun', motion: 'video',
};
export function GroupBadge({ g, tone = 'teal', size = 'md' }: { g: SignGroup; tone?: 'teal' | 'gold' | 'real' | 'muted'; size?: 'sm' | 'md' }) {
  const tones = { teal: 'bg-teal-soft text-teal-dark', gold: 'bg-gold-soft text-gold-dark', real: 'bg-real-soft text-real', muted: 'bg-obsidian-700 text-ink-500' };
  return (
    <span className={cx('grid shrink-0 place-items-center rounded-xl', size === 'sm' ? 'h-7 w-7' : 'h-9 w-9', tones[tone])}>
      <Icon name={GROUP_ICON[g]} className={size === 'sm' ? 'h-3.5 w-3.5' : 'h-[18px] w-[18px]'} />
    </span>
  );
}

/** Idle state: the six evidence groups the scan covers, so "Run" is never a black box. */
export function ReadyPanel({ kind, sens }: { kind: MediaKind | null; sens: Sensitivity }) {
  const { t } = useT();
  const applies = (g: SignGroup) => !kind || kind === 'video' || (kind === 'image' ? g !== 'voice' && g !== 'motion' : g === 'voice' || g === 'meta');
  return (
    <section className={cx(card, 'p-6')} data-testid="ready">
      <p className={kicker}>{t('ui.checks')}</p>
      <p className="mt-2 text-[15px] leading-relaxed text-ink-300">{kind ? t(`ui.checklist.${kind}`) : t('ui.loadHint')}</p>
      <div className="mt-5 grid grid-cols-2 gap-2.5">
        {GROUPS.map((g, i) => (
          <div key={g} className={cx('vx-rise flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-[13px] font-medium transition', applies(g) ? 'border-line bg-white text-ink-100' : 'border-dashed border-line bg-obsidian-950 text-ink-500')} style={{ animationDelay: `${i * 40}ms` }}>
            <GroupBadge g={g} size="sm" tone={applies(g) ? 'teal' : 'muted'} />
            <span className="leading-tight">{t(`grp.${g}`)}</span>
          </div>
        ))}
      </div>
      <div className="mt-5 flex items-center justify-between rounded-xl bg-obsidian-950 px-3.5 py-2.5 text-xs text-ink-400">
        <span>{t('sens.label')}</span><span className="font-semibold text-ink-100">{t(`sens.${sens}`)}</span>
      </div>
      <p className="mt-3 flex items-center gap-1.5 text-xs text-ink-500"><Icon name="shield" className="h-3.5 w-3.5 text-teal" />{t('ui.privacy')}</p>
    </section>
  );
}

/** Live stage pills: done pills turn teal with a check, the active one pulses, the rest wait in grey. */
export function ScanPanel({ kind, stage, pct }: { kind: MediaKind; stage: string; pct: number }) {
  const { t } = useT();
  const list = STAGES[kind];
  const at = Math.max(0, list.indexOf(stage));
  return (
    <section className={cx(card, 'p-6')} data-testid="scan-panel" aria-live="polite">
      <div className="flex items-center justify-between">
        <p className={kicker}>{t('ui.scanning')}</p>
        <span className="tnum rounded-full bg-teal-soft px-2.5 py-0.5 font-mono text-sm font-semibold text-teal-dark">{Math.round(pct)}%</span>
      </div>
      <div className="mt-3 h-2 overflow-hidden rounded-full bg-obsidian-700">
        <div className="vx-stripes h-full rounded-full bg-teal transition-[width] duration-300" style={{ width: `${Math.max(3, pct)}%` }} />
      </div>
      <ol className="mt-5 flex flex-col gap-2">
        {list.map((s, i) => {
          const state = i < at ? 'done' : i === at ? 'active' : 'todo';
          return (
            <li key={s} data-state={state}
              className={cx('flex items-center gap-3 rounded-full border px-3 py-2 text-[13px] transition-all duration-300',
                state === 'done' && 'border-teal/25 bg-teal-soft text-teal-dark',
                state === 'active' && 'vx-glow border-teal bg-white font-semibold text-ink-100',
                state === 'todo' && 'border-line bg-obsidian-950 text-ink-500')}>
              <span className={cx('grid h-6 w-6 shrink-0 place-items-center rounded-full', state === 'done' ? 'bg-teal text-white' : state === 'active' ? 'bg-teal-soft' : 'bg-obsidian-700')}>
                {state === 'done' && <Icon name="check" className="h-3.5 w-3.5" />}
                {state === 'active' && <span className="vx-spin h-3.5 w-3.5 rounded-full border-2 border-teal border-t-transparent" />}
                {state === 'todo' && <span className="tnum text-[10px] font-semibold">{i + 1}</span>}
              </span>
              {t(s)}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function useCountUp(target: number, ms = 700) {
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
  ai: { he: 'AI', heSub: 'נוצר בבינה מלאכותית', en: 'AI', enSub: 'AI-generated media', chip: 'bg-ai text-white', ring: '#E0484E', icon: 'alert' as const },
  authentic: { he: 'לא AI', heSub: 'מדיה אמיתית', en: 'Not AI', enSub: 'Authentic capture', chip: 'bg-real text-white', ring: '#0E9F6E', icon: 'check' as const },
  inconclusive: { he: 'לא חד־משמעי', heSub: 'נדרשת בדיקה נוספת', en: 'Inconclusive', enSub: 'Needs a second opinion', chip: 'bg-gold text-navy', ring: '#F5A623', icon: 'help' as const },
};
const NOUN: Record<MediaKind, { he: string; en: string }> = { image: { he: 'תמונה אמיתית', en: 'Authentic photo' }, video: { he: 'סרטון אמיתי', en: 'Authentic video' }, audio: { he: 'הקלטה אמיתית', en: 'Authentic recording' } };

export function VerdictPanel({ r }: { r: AnalysisResult }) {
  const { t, lang } = useT();
  const he = lang === 'he';
  const v = VERDICT[r.verdict];
  const sub = r.verdict === 'authentic' ? NOUN[r.info.kind] : { he: v.heSub, en: v.enSub };
  const ai = useCountUp(r.aiPercent), real = useCountUp(r.realPercent);
  const lead = r.verdict === 'authentic' ? real : ai;
  const { found, clear } = useMemo(() => signsFor(r, t), [r, t]);
  const groups = useMemo(() => breakdown(r), [r]);
  const [filter, setFilter] = useState<SignGroup | 'all'>('all');
  const [showAll, setShowAll] = useState(false);
  const inF = (s: Sign) => filter === 'all' || groupOf(s.id) === filter;
  const f = found.filter(inF), c = clear.filter(inF);
  const C = 2 * Math.PI * 42;

  return (
    <section className="vx-rise space-y-4" id="verdict" data-testid="verdict">
      {/* ---- verdict hero ---- */}
      <div className={cx(card, 'overflow-hidden')}>
        <div className="flex items-center gap-5 p-6">
          <div className="relative h-[108px] w-[108px] shrink-0" aria-hidden>
            <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90">
              <circle cx="50" cy="50" r="42" fill="none" stroke="#EEF2F7" strokeWidth="9" />
              <circle cx="50" cy="50" r="42" fill="none" stroke={v.ring} strokeWidth="9" strokeLinecap="round"
                strokeDasharray={C} strokeDashoffset={C * (1 - lead / 100)} />
            </svg>
            <div className="absolute inset-0 grid place-items-center text-center">
              <div>
                <div className="tnum font-mono text-[22px] font-bold leading-none text-navy">{lead.toFixed(0)}<span className="text-sm">%</span></div>
                <div className="mt-1 text-[10px] font-semibold uppercase tracking-wider text-ink-500">{r.verdict === 'authentic' ? t('ui.realPct') : 'AI'}</div>
              </div>
            </div>
          </div>
          <div className="min-w-0" data-testid="verdict-badge" data-verdict={r.verdict}>
            <p className={kicker}>{t('ui.verdict')}</p>
            <div className={cx('mt-2 inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-[26px] font-bold leading-none shadow-card', v.chip)}>
              <Icon name={v.icon} className="h-5 w-5" strokeWidth={2.4} />{he ? v.he : v.en}
            </div>
            <p className="mt-2.5 text-[15px] font-semibold text-navy">{he ? sub.he : sub.en}</p>
            <p className="mt-0.5 text-xs text-ink-500" dir={he ? 'ltr' : 'rtl'}>{he ? `${v.en} · ${sub.en}` : `${v.he} · ${sub.he}`}</p>
          </div>
        </div>

        <div className="border-t border-line bg-obsidian-950 px-6 py-5" data-testid="split">
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl border border-line bg-white px-4 py-3">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-ink-400"><span className="h-2 w-2 rounded-full bg-ai" />{t('ui.aiPct')}</div>
              <div className="tnum mt-1 font-mono text-[28px] font-bold leading-none text-ai"><span data-testid="pct-ai" data-value={r.aiPercent.toFixed(1)}>{ai.toFixed(1)}</span>%</div>
            </div>
            <div className="rounded-xl border border-line bg-white px-4 py-3">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-ink-400"><span className="h-2 w-2 rounded-full bg-real" />{t('ui.realPct')}</div>
              <div className="tnum mt-1 font-mono text-[28px] font-bold leading-none text-real"><span data-testid="pct-real" data-value={r.realPercent.toFixed(1)}>{real.toFixed(1)}</span>%</div>
            </div>
          </div>
          <div className="mt-3 flex h-2.5 overflow-hidden rounded-full bg-obsidian-600">
            <div className="vx-fill bg-ai" style={{ width: `${r.aiPercent}%` }} />
            <div className="vx-fill flex-1 bg-real" style={{ animationDelay: '120ms' }} />
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-400">
            <span className="flex items-center gap-2">
              {t('ui.confidence')}
              <Stars value={r.confidence} />
              <span className="tnum font-mono font-semibold text-navy"><span data-testid="confidence">{r.confidence}</span>%</span>
            </span>
            <span className="rounded-full bg-navy-soft px-2.5 py-0.5 font-medium text-navy">{t(`sens.${r.sensitivity}`)}</span>
          </div>
        </div>
      </div>

      {/* ---- evidence breakdown ---- */}
      <div className={cx(card, 'p-5')} data-testid="breakdown">
        <p className={kicker}>{t('ui.breakdown')}</p>
        <ul className="mt-3 space-y-1">
          {groups.map((g, i) => {
            const na = g.checks === 0, pct = Math.round(g.ai * 100);
            const tone = na ? 'muted' : g.found ? 'gold' : pct <= 45 ? 'real' : 'teal';
            return (
              <li key={g.group}>
                <button onClick={() => !na && setFilter(filter === g.group ? 'all' : g.group)} disabled={na} data-group={g.group}
                  className={cx('grid w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-xl px-2 py-1.5 text-start transition', !na && 'hover:bg-obsidian-950', filter === g.group && 'bg-teal-soft')}>
                  <GroupBadge g={g.group} size="sm" tone={tone} />
                  <span className="min-w-0">
                    <span className="flex items-baseline justify-between gap-2 text-[13px] font-medium text-ink-100">
                      <span className="truncate">{t(`grp.${g.group}`)}</span>
                      <span className="shrink-0 text-[11px] font-normal text-ink-500">{na ? t('ui.notApplicable') : t(g.checks === 1 ? 'ui.oneCheck' : 'ui.nChecks', { n: g.checks })}</span>
                    </span>
                    <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-obsidian-700">
                      {!na && <span className={cx('vx-fill block h-full rounded-full', g.found ? 'bg-gold' : pct <= 45 ? 'bg-real' : 'bg-teal')} style={{ width: `${Math.max(4, pct)}%`, animationDelay: `${i * 60}ms` }} />}
                    </span>
                  </span>
                  <span className={cx('tnum w-10 text-end font-mono text-xs font-semibold', na ? 'text-ink-500' : g.found ? 'text-gold-dark' : 'text-ink-300')}>{na ? '—' : `${pct}%`}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>

      {/* ---- signs ---- */}
      <div className={cx(card, 'p-5')} data-testid="signs">
        <div className="flex items-center justify-between">
          <p className={kicker}>{t('ui.signsTitle')}</p>
          <span className={cx('rounded-full px-2.5 py-0.5 text-xs font-semibold', found.length ? 'bg-gold-soft text-gold-dark' : 'bg-real-soft text-real')}>
            {found.length ? `${found.length} · ${t('ui.found')}` : t('ui.noneFound')}
          </span>
        </div>
        <div className="-mx-1 mt-3 flex flex-wrap gap-1.5" role="tablist" data-testid="sign-chips">
          {(['all', ...GROUPS] as const).map((g) => {
            const n = g === 'all' ? found.length : found.filter((s) => groupOf(s.id) === g).length;
            const any = g === 'all' || groups.find((x) => x.group === g)!.checks > 0;
            return (
              <button key={g} role="tab" aria-selected={filter === g} onClick={() => setFilter(g)} data-testid={`chip-${g}`} disabled={!any}
                className={cx('inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition disabled:opacity-40',
                  filter === g ? 'border-teal bg-teal text-white shadow-card' : 'border-line bg-white text-ink-300 hover:border-teal/50 hover:text-teal-dark')}>
                <span className={filter === g ? 'text-white/70' : 'text-teal'}>#</span>{t(`grp.${g}`)}
                {n > 0 && <span className={cx('tnum grid h-4 min-w-4 place-items-center rounded-full px-1 text-[10px] font-bold', filter === g ? 'bg-white/25 text-white' : 'bg-gold text-navy')}>{n}</span>}
              </button>
            );
          })}
        </div>

        {f.length > 0 && <ul className="mt-4 space-y-2" data-testid="signs-found">{f.slice(0, 8).map((s, i) => <SignCard key={s.id} s={s} i={i} />)}</ul>}
        {c.length > 0 && (
          <ul className="mt-4 space-y-2" data-testid="signs-clear">
            {(showAll ? c : c.slice(0, 4)).map((s, i) => <SignCard key={s.id} s={s} i={i + f.length} />)}
          </ul>
        )}
        {!f.length && !c.length && <p className="mt-4 rounded-xl bg-obsidian-950 px-4 py-3 text-xs text-ink-500">{t('ui.noneInGroup')}</p>}
        {c.length > 4 && (
          <button onClick={() => setShowAll(!showAll)} className="mt-3 text-xs font-semibold text-teal-dark hover:text-teal">{showAll ? t('ui.hide') : `${t('ui.showMore')} +${c.length - 4}`}</button>
        )}
      </div>
    </section>
  );
}

function Stars({ value }: { value: number }) {
  const n = value / 20;
  return (
    <span className="inline-flex gap-0.5" aria-label={`${value}%`}>
      {[0, 1, 2, 3, 4].map((i) => {
        const fill = Math.max(0, Math.min(1, n - i));
        return (
          <span key={i} className="relative h-3.5 w-3.5">
            <svg viewBox="0 0 20 20" className="absolute inset-0 h-full w-full text-obsidian-500"><path fill="currentColor" d={STAR} /></svg>
            <span className="absolute inset-y-0 start-0 overflow-hidden" style={{ width: `${fill * 100}%` }}>
              <svg viewBox="0 0 20 20" className="h-3.5 w-3.5 text-gold"><path fill="currentColor" d={STAR} /></svg>
            </span>
          </span>
        );
      })}
    </span>
  );
}
const STAR = 'M10 1.5l2.6 5.6 6.1.7-4.5 4.1 1.2 6-5.4-3-5.4 3 1.2-6L1.3 7.8l6.1-.7z';

function SignCard({ s, i }: { s: Sign; i: number }) {
  const { t } = useT();
  const ai = s.tone === 'ai';
  const pct = Math.round(s.signal.aiScore * 100);
  return (
    <li className={cx('vx-rise grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-3 rounded-xl border p-3 transition hover:shadow-card', ai ? 'border-[#F7D9A3] bg-[#FFF9EE]' : 'border-line bg-white')}
      style={{ animationDelay: `${i * 35}ms` }} data-sign={s.id} data-tone={s.tone}>
      <GroupBadge g={groupOf(s.id)} tone={ai ? 'gold' : 'real'} size="sm" />
      <div className="min-w-0">
        <p className="text-[13px] font-medium leading-snug text-ink-100">{s.text}</p>
        <p className="mt-1 flex items-center gap-2 text-[11px] text-ink-500">
          <span className="shrink-0 font-semibold text-ink-400">{t(`cat.${s.category}`)}</span>
          <span className="truncate font-mono" title={s.detail} dir="ltr">{s.detail}</span>
        </p>
      </div>
      <span className={cx('tnum mt-0.5 inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[11px] font-bold', ai ? 'bg-gold text-navy' : 'bg-real-soft text-real')} title="AI-likelihood of this check">
        {ai ? <Icon name="alert" className="h-3 w-3" /> : <Icon name="check" className="h-3 w-3" />}{pct}
      </span>
    </li>
  );
}
