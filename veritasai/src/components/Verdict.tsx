import { useT } from '../i18n';
import { reasonsFor } from '../lib/reasons';
import type { AnalysisResult, MediaKind, Pillar, Verdict } from '../lib/types';
import { Chip, Icon, Panel, cx } from './ui';

const NOUN: Record<MediaKind, { he: string; en: string }> = {
  image: { he: 'תמונה', en: 'photo' }, video: { he: 'סרטון', en: 'video' }, audio: { he: 'הקלטה', en: 'recording' },
};
function words(v: Verdict, kind: MediaKind) {
  const fem = kind !== 'video';
  if (v === 'ai') return { he: 'AI', heSub: '(נוצר בבינה מלאכותית)', en: 'AI', enSub: '(AI-generated)' };
  if (v === 'authentic') return { he: 'לא AI', heSub: `(${NOUN[kind].he} אמיתי${fem ? 'ת' : ''})`, en: 'Not AI', enSub: `(authentic ${NOUN[kind].en})` };
  return { he: 'לא חד־משמעי', heSub: '(נדרשת בדיקה נוספת)', en: 'Inconclusive', enSub: '(verify further)' };
}
const TXT = { ai: 'text-ai', authentic: 'text-real', inconclusive: 'text-ink-300' } as const;
const DOT = { ai: 'bg-ai', real: 'bg-real', neutral: 'bg-ink-500' } as const;
const f1 = (n: number) => n.toFixed(1);

export function VerdictCard({ r }: { r: AnalysisResult }) {
  const { t, lang } = useT();
  const w = words(r.verdict, r.info.kind);
  const reasons = reasonsFor(r, t);
  const he = lang === 'he';
  return (
    <Panel id="verdict" className="p-6" >
      <div data-testid="verdict-badge" data-verdict={r.verdict}>
        <div className={cx('flex items-baseline gap-2.5', TXT[r.verdict])}>
          <Icon name={r.verdict === 'ai' ? 'alert' : r.verdict === 'authentic' ? 'check' : 'help'} className="h-6 w-6 shrink-0 self-center" />
          <span className="text-4xl font-semibold tracking-tight">{he ? w.he : w.en}</span>
        </div>
        <p className="mt-1.5 text-sm text-ink-300">{he ? w.heSub : w.enSub}</p>
        <p className="mt-0.5 text-xs text-ink-500" dir={he ? 'ltr' : 'rtl'}>{he ? `${w.en} ${w.enSub}` : `${w.he} ${w.heSub}`}</p>
      </div>

      <div className="mt-6 grid grid-cols-2 gap-4" data-testid="split">
        <div>
          <div className="font-mono text-2xl font-semibold text-real"><span data-testid="pct-real">{f1(r.realPercent)}</span>%</div>
          <div className="text-xs text-ink-400">{t('verdict.pctReal')}</div>
        </div>
        <div className="text-end">
          <div className="font-mono text-2xl font-semibold text-ai"><span data-testid="pct-ai">{f1(r.aiPercent)}</span>%</div>
          <div className="text-xs text-ink-400">{t('verdict.pctAi')}</div>
        </div>
        <div className="col-span-2 flex h-1.5 overflow-hidden rounded-full bg-obsidian-600">
          <div className="bg-real transition-all duration-500" style={{ width: `${r.realPercent}%` }} />
          <div className="flex-1 bg-ai" />
        </div>
      </div>
      <p className="mt-3 text-xs text-ink-500">{t('verdict.confidence')} <span className="font-mono text-ink-300" data-testid="confidence">{r.confidence}</span>%</p>

      <div className="mt-6 border-t border-line pt-5" data-testid="reasons">
        <h3 className="mb-3 text-xs font-medium text-ink-400">{t('ui.evidence')}</h3>
        <ul className="space-y-2.5">
          {reasons.map((x, i) => (
            <li key={i} className="flex items-start gap-2.5 text-[13.5px] leading-snug text-ink-200">
              <span className={cx('mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full', DOT[x.tone])} />{x.text}
            </li>
          ))}
        </ul>
      </div>
      {r.sampleOf && (
        <p className="mt-5 text-xs text-ink-500">{t('samples.expected')}: <b className={r.sampleOf.expected === 'ai' ? 'text-ai' : 'text-real'}>{r.sampleOf.expected === 'ai' ? t('verdict.aiShort') : t('verdict.realShort')}</b> · {r.sampleOf.label}</p>
      )}
    </Panel>
  );
}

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
