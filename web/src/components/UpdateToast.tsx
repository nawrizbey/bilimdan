import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useRegisterSW } from 'virtual:pwa-register/react';

// vite.config.ts's `registerType: 'autoUpdate'` bakes `auto = true` into the
// generated register script, which means it calls `onNeedReload` — not
// `onNeedRefresh` — right as the new service worker finishes activating
// (skipWaiting + clientsClaim already ran), and reloads by itself unless
// this callback takes over. A short grace toast here means a student
// mid-answer sees *something* instead of being silently yanked to a reload.
const RELOAD_GRACE_MS = 1500;

export function UpdateToast() {
  const { t } = useTranslation();
  const [reloading, setReloading] = useState(false);

  useRegisterSW({
    onRegisteredSW(_url, registration) {
      // The service worker file itself isn't cached for long by the browser,
      // but polling `registration.update()` catches a new deploy even on a
      // tab a student left open for hours.
      if (registration) {
        setInterval(() => void registration.update(), 60 * 60 * 1000);
      }
    },
    onNeedReload() {
      setReloading(true);
      setTimeout(() => window.location.reload(), RELOAD_GRACE_MS);
    },
  });

  if (!reloading) return null;

  return (
    <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 bg-text text-white rounded-[16px] py-3 px-5 flex items-center gap-3 shadow-lg animate-pop">
      <span className="text-[18px]" aria-hidden>
        ⬆️
      </span>
      <span className="font-display font-extrabold text-[13.5px]">{t('pwa.updateAvailable')}</span>
      <button
        onClick={() => window.location.reload()}
        className="bg-primary text-white border-none rounded-[10px] py-[7px] px-[14px] font-display font-extrabold text-[12.5px] cursor-pointer"
      >
        {t('pwa.updateReload')}
      </button>
    </div>
  );
}
