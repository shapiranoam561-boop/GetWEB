import { useEffect, useRef, useState } from 'react';
import { useT } from '../i18n';
import type { AnalysisResult, Signal } from '../lib/types';
import { Icon, Panel, cx } from './ui';

type Tab = 'original' | 'residual' | 'ela' | 'spectrogram';
const LOUPE = 150, ZOOM = 4;

export function Evidence({ r, selected }: { r: AnalysisResult; selected?: Signal | null }) {
  const { t } = useT();
  const tabs: Tab[] = ['original', ...(r.residualUrl ? ['residual' as const] : []), ...(r.elaUrl ? ['ela' as const] : []), ...(r.spectrogram ? ['spectrogram' as const] : [])];
  const [tab, setTab] = useState<Tab>(r.info.kind === 'audio' ? 'spectrogram' : 'original');
  const [fi, setFi] = useState(Math.floor(r.frames.length / 2));
  const [overlay, setOverlay] = useState(true);
  const undecodable = r.limits.some((l) => l.code === 'decode-failed') && r.frames.length === 0 && r.info.kind !== 'audio';
  const coarse = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches;
  const [loupe, setLoupe] = useState(true);
  const [pos, setPos] = useState<{ x: number; y: number; px: number; py: number } | null>(null);
  const media = useRef<HTMLImageElement | HTMLVideoElement | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const isVideo = r.info.kind === 'video';
  const frame = r.frames[Math.min(fi, r.frames.length - 1)];

  useEffect(() => { setTab(r.info.kind === 'audio' ? 'spectrogram' : 'original'); setFi(Math.floor(r.frames.length / 2)); }, [r.id, r.info.kind, r.frames.length]);
  useEffect(() => { if (isVideo && video.current && frame) video.current.currentTime = frame.time; }, [fi, isVideo, frame, tab]);

  const onMove = (e: React.MouseEvent) => {
    const el = media.current; if (!el || !loupe) return;
    const rect = el.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width, ny = (e.clientY - rect.top) / rect.height;
    if (nx < 0 || ny < 0 || nx > 1 || ny > 1) return setPos(null);
    setPos({ x: e.clientX - rect.left, y: e.clientY - rect.top, px: nx, py: ny });
    const c = canvas.current; const ctx = c?.getContext('2d');
    if (!c || !ctx) return;
    const w = el instanceof HTMLVideoElement ? el.videoWidth : el.naturalWidth, h = el instanceof HTMLVideoElement ? el.videoHeight : el.naturalHeight;
    if (!w || !h) return;
    const sw = LOUPE / ZOOM * (w / rect.width), sh = LOUPE / ZOOM * (h / rect.height);
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, LOUPE, LOUPE);
    try { ctx.drawImage(el, nx * w - sw / 2, ny * h - sh / 2, sw, sh, 0, 0, LOUPE, LOUPE); } catch { /* source not ready */ }
  };

  const showMedia = tab !== 'spectrogram';
  const src = tab === 'residual' ? r.residualUrl : tab === 'ela' ? r.elaUrl : r.previewUrl;
  const regions = selected?.region ? [selected.region] : [];

  return (
    <Panel title={t('ev.title')} right={
      <div className="flex items-center gap-1.5">
        {showMedia && tab === 'original' && !undecodable && (
          <>
            <Toggle on={overlay} onClick={() => setOverlay(!overlay)}>{t('ev.overlay')}</Toggle>
            <Toggle on={loupe} onClick={() => setLoupe(!loupe)}>{t('ev.loupe')}</Toggle>
          </>
        )}
      </div>}>
      <div className="p-4 sm:p-5">
        {tabs.length > 1 && (
          <div className="mb-4 inline-flex rounded-lg border border-line bg-obsidian-850 p-0.5" role="tablist">
            {tabs.map((x) => (
              <button key={x} role="tab" aria-selected={tab === x} onClick={() => setTab(x)} className={cx('rounded-md px-3 py-1.5 text-xs font-medium transition', tab === x ? 'bg-signal/20 text-signal' : 'text-ink-400 hover:text-ink-200')}>{t(`ev.${x}`)}</button>
            ))}
          </div>
        )}

        <div className="grid place-items-center rounded-xl border border-line bg-obsidian-950 [background-size:20px_20px] p-3">
          {undecodable ? (
            <div className="flex max-w-sm flex-col items-center gap-3 py-14 text-center" data-testid="evidence-failed">
              <span className="grid h-12 w-12 place-items-center rounded-2xl bg-gold-soft"><Icon name="alert" className="h-6 w-6 text-gold-dark" /></span>
              <p className="text-sm font-semibold text-navy">{t('ui.stageFailed')}</p>
              <p className="text-xs leading-relaxed text-ink-400">{t('ev.undecodable')}</p>
            </div>
          ) : showMedia ? (
            <div className="relative inline-block max-w-full select-none" onPointerMove={onMove} onPointerDown={onMove} onPointerLeave={(e) => { if (e.pointerType === 'mouse') setPos(null); }} style={{ cursor: loupe && tab === 'original' ? 'crosshair' : 'default' }}>
              {isVideo && tab === 'original' ? (
                <video ref={(el) => { video.current = el; media.current = el; }} src={r.previewUrl} muted playsInline preload="auto" className="block max-h-[520px] max-w-full rounded-md" data-testid="video-el" />
              ) : src ? (
                <img ref={(el) => { media.current = el; }} src={src} alt={r.info.name} className={cx('block max-h-[520px] max-w-full rounded-md', tab !== 'original' && 'min-h-[256px] [image-rendering:pixelated]')} data-testid="media-el" />
              ) : <div className="p-10 text-sm text-ink-400">{t('ev.noPreview')}</div>}
              {tab === 'original' && overlay && (
                <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox="0 0 1 1" preserveAspectRatio="none">
                  {(isVideo ? frame?.oval : r.frames[0]?.oval) && (
                    <polygon points={(isVideo ? frame?.oval : r.frames[0]?.oval)!.map((p) => p.join(',')).join(' ')} fill="rgba(18,159,169,.10)" stroke="#129FA9" strokeWidth="0.003" strokeDasharray="0.01 0.006" vectorEffect="non-scaling-stroke" style={{ strokeWidth: 1.5 }} />
                  )}
                  {regions.map((g, i) => (
                    <rect key={i} x={g.x} y={g.y} width={g.w} height={g.h} fill="rgba(255,90,110,.12)" stroke="#EF4444" vectorEffect="non-scaling-stroke" style={{ strokeWidth: 2 }} />
                  ))}
                </svg>
              )}
              {tab === 'original' && overlay && regions.map((g, i) => g.label && (
                <span key={i} className="pointer-events-none absolute rounded bg-ai px-1.5 py-0.5 text-[10px] font-semibold text-white" style={{ left: `${g.x * 100}%`, top: `calc(${g.y * 100}% - 18px)` }}>{g.label}</span>
              ))}
              {loupe && (
                <div data-testid="loupe" className="pointer-events-none absolute z-10 overflow-hidden rounded-full border-2 border-signal  shadow-lift" style={{ width: LOUPE, height: LOUPE, left: (pos?.x ?? 0) - LOUPE / 2, top: (pos?.y ?? 0) - LOUPE - 18, display: pos ? 'block' : 'none' }}>
                  <canvas ref={canvas} width={LOUPE} height={LOUPE} />
                  <span className="absolute inset-0 m-auto h-1 w-1 rounded-full bg-signal/80" />
                </div>
              )}
            </div>
          ) : (
            <div className="w-full">
              <div className="relative w-full overflow-hidden rounded-md">
                <img src={r.spectrogram} alt="spectrogram" className="block h-64 w-full [image-rendering:pixelated]" data-testid="spectrogram" />
                <div className="pointer-events-none absolute inset-y-0 start-0 flex flex-col justify-between py-1 ps-1 font-mono text-[10px] text-white/70">
                  <span>{Math.round((r.info.sampleRate ?? 44100) / 2000)} kHz</span><span>0</span>
                </div>
              </div>
            </div>
          )}
        </div>
        {tab === 'original' && loupe && showMedia && !undecodable && <p className="mt-2 text-center text-[11px] text-ink-500">{t(coarse ? 'ev.loupeHintTouch' : 'ev.loupeHint')}</p>}

        {isVideo && tab === 'original' && r.frames.length > 0 && (
          <div className="mt-4 space-y-3" data-testid="scrubber">
            <div className="flex items-center gap-3">
              <span className="font-mono text-xs text-ink-400">{t('ev.frame')} {fi + 1}/{r.frames.length}</span>
              <input type="range" min={0} max={r.frames.length - 1} value={fi} onChange={(e) => setFi(+e.target.value)} className="h-1 flex-1 cursor-pointer accent-[#129FA9]" aria-label={t('ev.frame')} />
              <span className="font-mono text-xs text-ink-400">{frame?.time.toFixed(2)}s</span>
            </div>
            <div className="flex gap-1 overflow-x-auto pb-1">
              {r.frames.map((f, i) => (
                <button key={f.index} onClick={() => setFi(i)} className={cx('relative h-11 shrink-0 overflow-hidden rounded border transition', i === fi ? 'border-signal ring-1 ring-signal' : 'border-line opacity-70 hover:opacity-100')} aria-label={`${t('ev.frame')} ${i + 1}`}>
                  <img src={f.url} alt="" className="h-full w-auto" />
                  {f.oval && <span className="absolute bottom-0.5 end-0.5 h-1.5 w-1.5 rounded-full bg-signal" />}
                </button>
              ))}
            </div>
          </div>
        )}
        {r.info.kind === 'audio' && <p className="mt-3 flex items-center gap-2 text-xs text-ink-500"><Icon name="audio" className="h-3.5 w-3.5" />{t('ev.noPreview')}</p>}
        {r.info.kind === 'audio' && <audio controls src={r.previewUrl} className="mt-3 w-full" />}
      </div>
    </Panel>
  );
}

function Toggle({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button onClick={onClick} aria-pressed={on} className={cx('inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] font-medium transition', on ? 'border-signal/40 bg-signal/15 text-signal' : 'border-line text-ink-400 hover:text-ink-200')}>
      <Icon name="eye" className="h-3 w-3" />{children}
    </button>
  );
}
