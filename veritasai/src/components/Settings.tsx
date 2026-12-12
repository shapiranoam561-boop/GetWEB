import { useEffect, useRef, useState } from 'react';
import { useT } from '../i18n';
import { ALL_PROVIDERS, getRuntimeConfig, setRuntimeConfig } from '../lib/providers';
import { Chip, Icon, cx } from './ui';

export function Settings({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const { t } = useT();
  const rc = getRuntimeConfig();
  const [proxy, setProxy] = useState(rc.proxyUrl ?? '');
  const [custom, setCustom] = useState(rc.customUrl ?? '');
  const [key, setKey] = useState(rc.customKey ?? '');
  const [bad, setBad] = useState<{ proxy?: boolean; custom?: boolean }>({});
  const first = useRef<HTMLInputElement>(null);
  useEffect(() => {
    first.current?.focus();
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose]);
  const save = () => {
    const b = { proxy: !validUrl(proxy), custom: !validUrl(custom) };
    setBad(b);
    if (b.proxy || b.custom) return;
    setRuntimeConfig({ proxyUrl: proxy.trim() || undefined, customUrl: custom.trim() || undefined, customKey: key.trim() || undefined }); onSaved(); onClose();
  };
  const field = (err?: boolean) => cx('w-full rounded-lg border bg-obsidian-900 px-3 py-2 font-mono text-xs text-ink-100 placeholder:text-ink-500 focus:border-teal-dark', err ? 'border-ai' : 'border-line');
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-navy/40 backdrop-blur-[2px] p-4 " onClick={onClose} role="dialog" aria-modal="true" aria-labelledby="settings-title" data-testid="settings">
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-line bg-obsidian-850 p-6 " onClick={(e) => e.stopPropagation()}>
        <div className="mb-1 flex items-center justify-between"><h2 id="settings-title" className="text-lg font-semibold text-ink-100">{t('settings.title')}</h2><button onClick={onClose} aria-label={t('settings.close')} className="rounded-full p-1.5 text-ink-400 hover:bg-obsidian-600"><Icon name="x" /></button></div>
        <p className="mb-5 text-sm text-ink-400">{t('settings.intro')}</p>

        <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-ink-400">{t('settings.status')}</h3>
        <ul className="mb-6 divide-y divide-white/[0.06] rounded-xl border border-line">
          {ALL_PROVIDERS.map((p) => (
            <li key={p.id} className="flex items-center justify-between px-4 py-2.5 text-sm"><span className="text-ink-200">{p.name}</span>
              <Chip tone={p.isConfigured() ? 'real' : 'neutral'}>{p.isConfigured() ? t('settings.configured') : t('settings.notConfigured')}</Chip></li>
          ))}
        </ul>

        <div className="space-y-4">
          <label className="block"><span className="mb-1 block text-xs text-ink-300">{t('settings.proxy')}</span><input ref={first} type="url" inputMode="url" className={field(bad.proxy)} dir="ltr" placeholder="http://localhost:8787" value={proxy} aria-invalid={bad.proxy || undefined} aria-describedby={bad.proxy ? 'err-proxy' : undefined} data-testid="proxy-url" onChange={(e) => setProxy(e.target.value)} />
            {bad.proxy && <span id="err-proxy" className="mt-1 block text-xs text-ai" data-testid="url-error">{t('settings.badUrl')}</span>}</label>
          <label className="block"><span className="mb-1 block text-xs text-ink-300">{t('settings.custom')}</span><input type="url" inputMode="url" className={field(bad.custom)} dir="ltr" placeholder="https://detector.example.com/v1/detect" value={custom} aria-invalid={bad.custom || undefined} aria-describedby={bad.custom ? 'err-custom' : undefined} onChange={(e) => setCustom(e.target.value)} />
            {bad.custom && <span id="err-custom" className="mt-1 block text-xs text-ai">{t('settings.badUrl')}</span>}</label>
          <label className="block"><span className="mb-1 block text-xs text-ink-300">{t('settings.customKey')}</span><input className={field()} dir="ltr" type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} /></label>
        </div>
        <p className="mt-3 text-[11.5px] text-ink-500">{t('settings.note')}</p>

        <h3 className="mb-2 mt-6 text-[11px] font-semibold uppercase tracking-[0.16em] text-ink-400">{t('settings.envTitle')}</h3>
        <pre dir="ltr" className="overflow-x-auto rounded-xl border border-line bg-obsidian-950 p-4 font-mono text-[11.5px] leading-relaxed text-ink-300">{`# veritasai/.env  (frontend)
VITE_VERITAS_PROXY_URL=http://localhost:8787
# …or your own inference endpoint
VITE_VERITAS_CUSTOM_URL=https://detector.example.com/v1/detect

# veritasai/.env.server  (proxy — keys stay server-side)
SIGHTENGINE_USER=…   SIGHTENGINE_SECRET=…
HIVE_API_KEY=…
CUSTOM_UPSTREAM_URL=…  CUSTOM_UPSTREAM_KEY=…`}</pre>
        <div className="mt-6 flex justify-end gap-2">
          <button onClick={onClose} className="rounded-lg border border-line px-4 py-2 text-sm text-ink-300 hover:bg-obsidian-700">{t('settings.close')}</button>
          <button onClick={save} data-testid="settings-save" className="rounded-lg bg-teal-dark px-4 py-2 text-sm font-semibold text-white hover:bg-navy">{t('settings.save')}</button>
        </div>
      </div>
    </div>
  );
}

/** Empty is allowed (= not configured); otherwise only absolute http(s) URLs. */
function validUrl(v: string): boolean {
  const s = v.trim();
  if (!s) return true;
  try { const u = new URL(s); return (u.protocol === 'https:' || u.protocol === 'http:') && !!u.hostname; } catch { return false; }
}
