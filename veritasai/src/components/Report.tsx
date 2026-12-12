import { useEffect, useMemo, useRef, useState } from 'react';
import { useT } from '../i18n';
import { groupApplies, groupOf, groupStatus, GROUPS, signsFor, STAGES, unverifiedFor, type Sign, type SignGroup, type Unverified } from '../lib/signs';
import { QUALITY } from '../lib/engine';
import type { AnalysisResult, Limit, MediaKind, Sensitivity } from '../lib/types';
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
export function ReadyPanel({ kind, sens, api }: { kind: MediaKind | null; sens: Sensitivity; api: boolean }) {
  const { t } = useT();
  const applies = (g: SignGroup) => !kind || groupApplies(g, kind);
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
      <p className="mt-3 flex items-center gap-1.5 text-xs text-ink-500"><Icon name="shield" className="h-3.5 w-3.5 text-teal-dark" />{t('ui.privacy')}</p>
      {api && <p className="mt-1 flex items-center gap-1.5 text-xs text-gold-dark"><Icon name="globe" className="h-3.5 w-3.5" />{t('ui.privacyApi')}</p>}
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
              <span className={cx('grid h-6 w-6 shrink-0 place-items-center rounded-full', state === 'done' ? 'bg-teal-dark text-white' : state === 'active' ? 'bg-teal-soft' : 'bg-obsidian-700')}>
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
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) { setV(target); return; }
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

/** Visual identity of the three verdicts. Inconclusive is its own neutral state, never a softened AI or real. */
const LOOK = {
  ai: { tile: 'bg-ai text-white', text: 'text-ai', icon: 'alert' as const },
  authentic: { tile: 'bg-real text-white', text: 'text-real', icon: 'check' as const },
  inconclusive: { tile: 'bg-gold-soft text-gold-dark ring-1 ring-inset ring-gold/40', text: 'text-navy', icon: 'help' as const },
};
const OTHER_LANG = {
  en: { ai: 'Likely AI-generated', authentic: 'Likely real (not AI-generated)', inconclusive: 'Inconclusive / cannot determine' },
  he: { ai: 'כנראה נוצר ב-AI', authentic: 'כנראה אמיתי (לא נוצר ב-AI)', inconclusive: 'לא חד־משמעי / לא ניתן לקבוע' },
};

/** Human sentence for one limit. Decode failures carry a machine reason ("decode: codec") that maps to plain language. */
export function limitText(l: Limit, t: (k: string, p?: Record<string, string | number>) => string): string {
  if (l.code === 'decode-failed') {
    const m = /^decode: ([\w-]+)/.exec(l.detail ?? '');
    const k = `limit.decode.${m?.[1] ?? 'other'}`;
    return t('limit.decode-failed', { x: t(k) !== k ? t(k) : t('limit.decode.other') });
  }
  const min = l.code === 'too-short' ? `${QUALITY.minVideoSec} s` : `${QUALITY.minSide}`;
  return t(`limit.${l.code}`, { x: l.detail ?? '', min });
}

export function VerdictPanel({ r }: { r: AnalysisResult }) {
  const { t, lang } = useT();
  const look = LOOK[r.verdict];
  // Integers shown on screen always add up to 100.
  const aiInt = Math.round(r.aiPercent);
  const ai = useCountUp(aiInt), real = useCountUp(100 - aiInt);
  const { found, clear } = useMemo(() => signsFor(r, t), [r, t]);
  const unv = useMemo(() => unverifiedFor(r, t), [r, t]);
  const groups = useMemo(() => groupStatus(r, found, clear, unv), [r, found, clear, unv]);
  const [filter, setFilter] = useState<SignGroup | 'all'>('all');
  const blocked = r.limits.some((l) => l.blocking);
  const why = r.verdict === 'inconclusive' ? (blocked ? t('v.why.blocked') : t(r.lean ? `lean.${r.lean}` : 'lean.none')) : t(`v.why.${r.verdict}`);
  const levels = ['low', 'moderate', 'high'] as const;
  const lvl = levels.indexOf(r.confidenceLevel);
  const inF = <T extends { id: string }>(x: T & { group?: SignGroup }) => filter === 'all' || (x.group ?? groupOf(x.id)) === filter;

  return (
    <section className="vx-rise space-y-4" id="verdict" data-testid="verdict" aria-labelledby="verdict-title">
      {/* ---- verdict ---- */}
      <div className={cx(card, 'overflow-hidden')}>
        <div className="p-6" role="status" aria-live="polite">
          <p className={kicker}>{t('ui.verdict')}</p>
          <div className="mt-3 flex items-start gap-4" data-testid="verdict-badge" data-verdict={r.verdict}>
            <span className={cx('grid h-12 w-12 shrink-0 place-items-center rounded-2xl', look.tile)}><Icon name={look.icon} className="h-6 w-6" strokeWidth={2.2} /></span>
            <div className="min-w-0">
              <h2 id="verdict-title" className={cx('text-[22px] font-extrabold leading-tight tracking-tight sm:text-[24px]', look.text)}>{t(`v.${r.verdict}`)}</h2>
              <p className="mt-0.5 text-xs text-ink-500" dir={lang === 'he' ? 'ltr' : 'rtl'} lang={lang === 'he' ? 'en' : 'he'}>{OTHER_LANG[lang === 'he' ? 'en' : 'he'][r.verdict]}</p>
            </div>
          </div>
          <p className="mt-4 text-[14px] leading-relaxed text-ink-300" data-testid="verdict-why">{why}</p>

          {/* confidence band */}
          <div className="mt-5" data-testid="confidence" data-level={r.confidenceLevel} data-value={r.confidence}>
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-xs font-semibold text-ink-400">{t('conf.label')}</span>
              <span className="text-sm font-bold text-navy">{r.scored ? t(`conf.${r.confidenceLevel}`) : t('conf.none')}</span>
            </div>
            <div className="mt-1.5 grid grid-cols-3 gap-1" aria-hidden>
              {levels.map((l, i) => <span key={l} className={cx('h-2 rounded-full', r.scored && i <= lvl ? (r.verdict === 'inconclusive' ? 'bg-gold' : 'bg-teal-dark') : 'bg-obsidian-600')} />)}
            </div>
            <p className="mt-1.5 text-[11.5px] leading-snug text-ink-500">{t('conf.hint')} <span className="tnum whitespace-nowrap font-medium text-ink-400">({t('conf.basis', { f: found.length, c: clear.length, u: unv.length })})</span></p>
          </div>
        </div>

        {/* score */}
        <div className="border-t border-line bg-obsidian-950 px-6 py-5" data-testid="split">
          <div className="flex items-baseline justify-between gap-3">
            <p className="text-xs font-semibold text-ink-400">{t('score.title')}</p>
            <span className="text-[11px] text-ink-500">{t(`sens.${r.sensitivity}`)}</span>
          </div>
          {r.scored ? (
            <>
              <div className={cx('mt-2 grid grid-cols-2 gap-3', r.verdict === 'inconclusive' && 'opacity-80')}>
                <div className="rounded-xl border border-line bg-white px-4 py-2.5">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-ink-400"><span className="h-2 w-2 rounded-full bg-ai" />{t('score.ai')}</div>
                  <div className="tnum mt-0.5 font-mono text-[26px] font-bold leading-none text-ai"><span data-testid="pct-ai" data-value={r.aiPercent.toFixed(1)}>{Math.round(ai)}</span>%</div>
                </div>
                <div className="rounded-xl border border-line bg-white px-4 py-2.5">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-ink-400"><span className="h-2 w-2 rounded-full bg-real" />{t('score.real')}</div>
                  <div className="tnum mt-0.5 font-mono text-[26px] font-bold leading-none text-real"><span data-testid="pct-real" data-value={r.realPercent.toFixed(1)}>{Math.round(real)}</span>%</div>
                </div>
              </div>
              <div className="mt-3 flex h-2 overflow-hidden rounded-full bg-obsidian-600" role="img" aria-label={`${t('score.ai')} ${aiInt}%, ${t('score.real')} ${100 - aiInt}%`}>
                <div className="vx-fill bg-ai" style={{ width: `${r.aiPercent}%` }} />
                <div className="vx-fill flex-1 bg-real" style={{ animationDelay: '120ms' }} />
              </div>
              <p className="mt-2 text-[11.5px] text-ink-500">{t('score.hint')}</p>
            </>
          ) : (
            <p className="mt-2 text-sm text-ink-400" data-testid="no-score">{t('score.none')}
              <span hidden data-testid="pct-ai" data-value={r.aiPercent.toFixed(1)} /><span hidden data-testid="pct-real" data-value={r.realPercent.toFixed(1)} /></p>
          )}
        </div>

        {/* limits */}
        {r.limits.length > 0 && (
          <div className="border-t border-line px-6 py-4" data-testid="limits">
            <p className="text-xs font-semibold text-ink-400">{t('limits.title')}</p>
            <ul className="mt-2 space-y-1.5">
              {r.limits.map((l) => (
                <li key={l.code} data-limit={l.code} className={cx('flex items-start gap-2 text-[13px] leading-snug', l.blocking ? 'text-navy' : 'text-ink-300')}>
                  <Icon name={l.blocking ? 'alert' : 'help'} className={cx('mt-0.5 h-4 w-4 shrink-0', l.blocking ? 'text-gold-dark' : 'text-ink-500')} />
                  <span>{limitText(l, t)}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* always-visible limitations */}
        <div className="border-t border-line bg-navy-soft px-6 py-4" data-testid="disclaimer">
          <p className="flex items-center gap-1.5 text-xs font-bold text-navy"><Icon name="shield" className="h-3.5 w-3.5" />{t('lim.title')}</p>
          <p className="mt-1 text-[12.5px] leading-relaxed text-ink-300">{t('lim.body')}</p>
        </div>
      </div>

      {/* ---- breakdown by group ---- */}
      <div className={cx(card, 'p-5')} data-testid="breakdown">
        <p className={kicker}>{t('ui.breakdown')}</p>
        <ul className="mt-3 space-y-1">
          {groups.map((g) => {
            const nothing = g.applies && !g.found && !g.clear && !g.unverified;
            const tone = !g.applies ? 'muted' : g.found ? 'gold' : g.clear && !g.unverified ? 'real' : 'teal';
            return (
              <li key={g.group}>
                <button onClick={() => g.applies && setFilter(filter === g.group ? 'all' : g.group)} disabled={!g.applies} data-group={g.group} aria-pressed={filter === g.group}
                  className={cx('flex w-full items-center gap-3 rounded-xl px-2 py-1.5 text-start transition', g.applies && 'hover:bg-obsidian-950', filter === g.group && 'bg-teal-soft')}>
                  <GroupBadge g={g.group} size="sm" tone={tone} />
                  <span className={cx('min-w-0 flex-1 truncate text-[13px] font-medium', g.applies ? 'text-ink-100' : 'text-ink-500')}>{t(`grp.${g.group}`)}</span>
                  <span className="flex shrink-0 flex-wrap justify-end gap-1 text-[11px] font-semibold">
                    {!g.applies && <span className="text-ink-500">{t('gs.na')}</span>}
                    {nothing && <span className="rounded-full bg-obsidian-700 px-2 py-0.5 text-ink-400">{t('gs.none')}</span>}
                    {g.found > 0 && <span className="rounded-full bg-gold-soft px-2 py-0.5 text-gold-dark">{t('gs.ai', { n: g.found })}</span>}
                    {g.clear > 0 && <span className="rounded-full bg-real-soft px-2 py-0.5 text-real">{t('gs.clear', { n: g.clear })}</span>}
                    {g.unverified > 0 && <span className="rounded-full bg-obsidian-700 px-2 py-0.5 text-ink-400">{t('gs.unv', { n: g.unverified })}</span>}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>

      {/* ---- the three states, kept separate ---- */}
      <div className={cx(card, 'p-5')} data-testid="signs">
        <p className={kicker}>{t('ui.signsTitle')}</p>
        <div className="-mx-1 mt-3 flex flex-wrap gap-1.5" data-testid="sign-chips" role="group" aria-label={t('ui.breakdown')}>
          {(['all', ...GROUPS] as const).map((g) => {
            const n = g === 'all' ? found.length : found.filter((s) => groupOf(s.id) === g).length;
            const any = g === 'all' || groupApplies(g, r.info.kind);
            return (
              <button key={g} aria-pressed={filter === g} onClick={() => setFilter(g)} data-testid={`chip-${g}`} disabled={!any}
                className={cx('inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition disabled:opacity-40',
                  filter === g ? 'border-teal-dark bg-teal-dark text-white shadow-card' : 'border-line bg-white text-ink-300 hover:border-teal/60 hover:text-teal-dark')}>
                <span aria-hidden className={filter === g ? 'text-white/80' : 'text-teal-dark'}>#</span>{t(`grp.${g}`)}
                {n > 0 && <span className={cx('tnum grid h-4 min-w-4 place-items-center rounded-full px-1 text-[10px] font-bold', filter === g ? 'bg-white/25 text-white' : 'bg-gold text-navy')}>{n}</span>}
              </button>
            );
          })}
        </div>
        <StateList state="found" items={found.filter(inF)} />
        <StateList state="clear" items={clear.filter(inF)} />
        <UnverifiedList items={unv.filter(inF)} />
      </div>
    </section>
  );
}

const STATE_LOOK = {
  found: { dot: 'bg-gold', title: 'text-gold-dark' },
  clear: { dot: 'bg-real', title: 'text-real' },
  unverified: { dot: 'bg-ink-500', title: 'text-ink-400' },
};
function StateHeader({ state, n }: { state: 'found' | 'clear' | 'unverified'; n: number }) {
  const { t } = useT();
  return (
    <div className="mt-5 flex items-start justify-between gap-3 border-t border-line pt-4 first:mt-4">
      <div>
        <h3 className={cx('flex items-center gap-2 text-[13px] font-bold', STATE_LOOK[state].title)}><span className={cx('h-2.5 w-2.5 rounded-full', STATE_LOOK[state].dot)} />{t(`state.${state}`)}</h3>
        <p className="mt-0.5 text-[11.5px] text-ink-500">{t(`state.${state}.hint`)}</p>
      </div>
      <span className="tnum rounded-full bg-obsidian-700 px-2 py-0.5 font-mono text-xs font-semibold text-ink-400">{n}</span>
    </div>
  );
}

function StateList({ state, items }: { state: 'found' | 'clear'; items: Sign[] }) {
  const { t } = useT();
  const [all, setAll] = useState(false);
  const cap = state === 'found' ? 8 : 4;
  return (
    <div>
      <StateHeader state={state} n={items.length} />
      {items.length ? (
        <ul className="mt-3 space-y-2" data-testid={`signs-${state}`}>{(all ? items : items.slice(0, cap)).map((s, i) => <SignCard key={s.id} s={s} i={i} />)}</ul>
      ) : <p className="mt-2 text-xs text-ink-500" data-testid={`signs-${state}-empty`}>{t(`state.${state}.none`)}</p>}
      {items.length > cap && <button onClick={() => setAll(!all)} className="mt-2 text-xs font-semibold text-teal-dark hover:underline">{all ? t('ui.hide') : `${t('ui.showMore')} +${items.length - cap}`}</button>}
    </div>
  );
}

function UnverifiedList({ items }: { items: Unverified[] }) {
  const { t } = useT();
  return (
    <div>
      <StateHeader state="unverified" n={items.length} />
      {items.length ? (
        <ul className="mt-3 space-y-1.5" data-testid="signs-unverified">
          {items.map((u) => (
            <li key={u.id} data-unverified={u.id} className="flex items-start gap-2.5 rounded-xl border border-dashed border-obsidian-500 bg-obsidian-950 px-3 py-2">
              <GroupBadge g={u.group} size="sm" tone="muted" />
              <div className="min-w-0 pt-0.5">
                <p className="text-[13px] leading-snug text-ink-300">{u.text}</p>
                {u.detail && <p className="mt-0.5 truncate font-mono text-[11px] text-ink-500" dir="ltr" title={u.detail}>{u.detail}</p>}
              </div>
            </li>
          ))}
        </ul>
      ) : <p className="mt-2 text-xs text-ink-500">{t('state.unverified.none')}</p>}
    </div>
  );
}

function SignCard({ s, i }: { s: Sign; i: number }) {
  const { t } = useT();
  const ai = s.tone === 'ai';
  const pct = Math.round(s.signal.aiScore * 100);
  return (
    <li className={cx('vx-rise grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-3 rounded-xl border p-3', ai ? 'border-[#F2D08F] bg-[#FFF9EE]' : 'border-line bg-white')}
      style={{ animationDelay: `${i * 35}ms` }} data-sign={s.id} data-tone={s.tone}>
      <GroupBadge g={groupOf(s.id)} tone={ai ? 'gold' : 'real'} size="sm" />
      <div className="min-w-0">
        <p className="text-[13px] font-medium leading-snug text-ink-100">{s.text}</p>
        <p className="mt-1 flex items-center gap-2 text-[11px] text-ink-500">
          <span className="shrink-0 font-semibold text-ink-400">{t(`cat.${s.category}`)}</span>
          <span className="truncate font-mono" title={s.detail} dir="ltr">{s.detail}</span>
        </p>
      </div>
      <span className={cx('tnum mt-0.5 inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[11px] font-bold', ai ? 'bg-gold text-navy' : 'bg-real-soft text-real')}
        title={`${pct}/100 AI-likelihood for this check`} aria-label={`${pct} of 100`}>
        {ai ? <Icon name="alert" className="h-3 w-3" /> : <Icon name="check" className="h-3 w-3" />}{pct}
      </span>
    </li>
  );
}
