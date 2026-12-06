import { useState } from 'react';
import { useT } from '../i18n';
import { ALL_PROVIDERS, getRuntimeConfig, setRuntimeConfig } from '../lib/providers';
import { Chip, Icon, cx } from './ui';

export function Settings({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const { t } = useT();
  const rc = getRuntimeConfig();
  const [proxy, setProxy] = useState(rc.proxyUrl ?? '');
  const [custom, setCustom] = useState(rc.customUrl ?? '');
  const [key, setKey] = useState(rc.customKey ?? '');
  const save = () => { setRuntimeConfig({ proxyUrl: proxy.trim() || undefined, customUrl: custom.trim() || undefined, customKey: key.trim() || undefined }); onSaved(); onClose(); };
  const field = 'w-full rounded-lg border border-white/10 bg-obsidian-900 px-3 py-2 font-mono text-xs text-ink-100 outline-none placeholder:text-ink-500 focus:border-signal/60';
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4 backdrop-blur-sm" onClick={onClose} role="dialog" aria-modal="true" data-testid="settings">
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-white/10 bg-obsidian-850 p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-1 flex items-center justify-between"><h2 className="text-lg font-semibold text-ink-100">{t('settings.title')}</h2><button onClick={onClose} aria-label={t('settings.close')} className="rounded-full p-1.5 text-ink-400 hover:bg-white/10"><Icon name="x" /></button></div>
        <p className="mb-5 text-sm text-ink-400">{t('settings.intro')}</p>

        <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-ink-400">{t('settings.status')}</h3>
        <ul className="mb-6 divide-y divide-white/[0.06] rounded-xl border border-white/[0.07]">
          {ALL_PROVIDERS.map((p) => (
            <li key={p.id} className="flex items-center justify-between px-4 py-2.5 text-sm"><span className="text-ink-200">{p.name}</span>
              <Chip tone={p.isConfigured() ? 'real' : 'neutral'}>{p.isConfigured() ? t('settings.configured') : t('settings.notConfigured')}</Chip></li>
          ))}
        </ul>

        <div className="space-y-4">
          <label className="block"><span className="mb-1 block text-xs text-ink-300">{t('settings.proxy')}</span><input className={field} dir="ltr" placeholder="http://localhost:8787" value={proxy} onChange={(e) => setProxy(e.target.value)} /></label>
          <label className="block"><span className="mb-1 block text-xs text-ink-300">{t('settings.custom')}</span><input className={field} dir="ltr" placeholder="https://detector.example.com/v1/detect" value={custom} onChange={(e) => setCustom(e.target.value)} /></label>
          <label className="block"><span className="mb-1 block text-xs text-ink-300">{t('settings.customKey')}</span><input className={field} dir="ltr" type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} /></label>
        </div>
        <p className="mt-3 text-[11.5px] text-ink-500">{t('settings.note')}</p>

        <h3 className="mb-2 mt-6 text-[11px] font-semibold uppercase tracking-[0.16em] text-ink-400">{t('settings.envTitle')}</h3>
        <pre dir="ltr" className="overflow-x-auto rounded-xl border border-white/[0.07] bg-obsidian-950 p-4 font-mono text-[11.5px] leading-relaxed text-ink-300">{`# veritasai/.env  (frontend)
VITE_VERITAS_PROXY_URL=http://localhost:8787
# …or your own inference endpoint
VITE_VERITAS_CUSTOM_URL=https://detector.example.com/v1/detect

# veritasai/.env.server  (proxy — keys stay server-side)
SIGHTENGINE_USER=…   SIGHTENGINE_SECRET=…
HIVE_API_KEY=…
CUSTOM_UPSTREAM_URL=…  CUSTOM_UPSTREAM_KEY=…`}</pre>
        <div className="mt-6 flex justify-end gap-2">
          <button onClick={onClose} className="rounded-lg border border-white/10 px-4 py-2 text-sm text-ink-300 hover:bg-white/5">{t('settings.close')}</button>
          <button onClick={save} className={cx('rounded-lg bg-signal px-4 py-2 text-sm font-semibold text-obsidian-950 hover:brightness-110')}>{t('settings.save')}</button>
        </div>
      </div>
    </div>
  );
}
