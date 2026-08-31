import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { LogoMark } from '../components/LogoMark';
import { useAppStore } from '../store/useAppStore';
import { SUPPORTED_LANGS, type SupportedLang } from '../i18n';
import { APP_NAME } from '../lib/brand';

// Endonyms, as in LanguageSwitcher — a language names itself the same way
// whichever locale the page happens to be in.
const LANG_LABELS: Record<SupportedLang, string> = {
  en: 'English',
  kaa: 'Qaraqalpaqsha',
  uz: "O'zbekcha",
};

/**
 * Public page for the project introduction video, one per interface language.
 *
 * The files are NOT part of the bundle: they are served straight from
 * /media/bilimdan-<lang>.mp4 on the web root, so a new recording is an upload
 * rather than a rebuild and deploy. nginx serves real files before the SPA
 * fallback, and web/deploy.sh excludes /media from its --delete so a deploy
 * cannot wipe them.
 *
 * The page is deliberately usable before any file exists: a missing or broken
 * source shows an explanatory panel instead of a dead player, because the URL
 * is handed out before the recordings are finished.
 */
export function VideoScreen() {
  const { t, i18n } = useTranslation();
  const setUiLang = useAppStore((s) => s.setUiLang);
  const lang = (SUPPORTED_LANGS as readonly string[]).includes(i18n.language)
    ? (i18n.language as SupportedLang)
    : 'en';

  useEffect(() => {
    document.title = `${t('video.title')} · ${APP_NAME}`;
  }, [t]);

  const src = `/media/bilimdan-${lang}.mp4`;

  // Ask the server whether the file is there, rather than waiting for the
  // <video> element to report failure. A media `error` event does not bubble,
  // and the browser can raise it while loading the src attribute before React
  // has attached its handler — so onError alone silently leaves a dead black
  // player on screen. This was observed in production with no video uploaded.
  //
  // Keyed by url rather than held as one status: an unlisted key IS the
  // "checking" state, so switching language needs no synchronous reset, and a
  // language already checked renders instantly when the visitor switches back.
  const [available, setAvailable] = useState<Record<string, boolean>>({});
  useEffect(() => {
    let cancelled = false;
    fetch(src, { method: 'HEAD' })
      .then((res) => {
        if (!cancelled) setAvailable((prev) => ({ ...prev, [src]: res.ok }));
      })
      .catch(() => {
        if (!cancelled) setAvailable((prev) => ({ ...prev, [src]: false }));
      });
    return () => {
      cancelled = true;
    };
  }, [src]);

  const state = !(src in available) ? 'checking' : available[src] ? 'ready' : 'missing';

  return (
    <div className="min-h-screen bg-app-bg">
      <header className="bg-primary-darker">
        <div className="max-w-[880px] mx-auto px-5 py-4 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-[10px] no-underline">
            <LogoMark size={34} />
            <span className="font-display font-extrabold text-[18px] text-white">{APP_NAME}</span>
          </Link>
          <Link
            to="/"
            className="text-[13px] font-extrabold text-white/90 no-underline rounded-full px-4 py-2 bg-white/15"
          >
            {t('video.ctaHome')}
          </Link>
        </div>
      </header>

      <main className="max-w-[880px] mx-auto px-5 py-8">
        <div className="text-[11px] font-extrabold tracking-[.14em] uppercase text-primary-darker mb-2">
          {t('video.eyebrow')}
        </div>
        <h1 className="font-display font-extrabold text-[30px] leading-tight text-text m-0 mb-2">{t('video.title')}</h1>
        <p className="text-[15px] font-bold text-text-soft leading-relaxed m-0 mb-6">{t('video.subtitle')}</p>

        <div className="mb-4">
          <div className="text-[12px] font-extrabold text-text-softer mb-2">{t('video.chooseLang')}</div>
          <div className="inline-flex flex-wrap gap-2">
            {(SUPPORTED_LANGS as readonly SupportedLang[]).map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => setUiLang(code)}
                aria-pressed={lang === code}
                className="rounded-full px-4 py-2 text-[13px] font-extrabold cursor-pointer transition-colors"
                style={{
                  background: lang === code ? '#15803D' : '#fff',
                  color: lang === code ? '#fff' : '#0F172A',
                  border: `1.5px solid ${lang === code ? '#15803D' : '#E8EDF3'}`,
                }}
              >
                {LANG_LABELS[code]}
              </button>
            ))}
          </div>
        </div>

        {state === 'checking' && (
          <div className="w-full rounded-[20px] bg-border-3" style={{ aspectRatio: '16 / 9' }} />
        )}

        {state === 'missing' && (
          <div
            className="bg-white border border-border-2 rounded-[20px] p-8 text-center"
            style={{ boxShadow: '0 2px 10px rgba(15,23,42,.04)' }}
          >
            <div className="font-display font-extrabold text-[17px] text-text mb-2">{t('video.notReady')}</div>
            <p className="text-[13.5px] font-bold text-text-soft m-0">{t('video.notReadyHint')}</p>
          </div>
        )}

        {state === 'ready' && (
          <video
            // `key` forces a fresh element per language: reusing one and only
            // swapping src leaves the previous video's buffered data in place.
            key={lang}
            src={src}
            controls
            playsInline
            preload="metadata"
            poster={`/media/bilimdan-${lang}.jpg`}
            className="w-full rounded-[20px] bg-black block"
            style={{ aspectRatio: '16 / 9', boxShadow: '0 2px 10px rgba(15,23,42,.06)' }}
          />
        )}

        <div className="mt-7 flex flex-wrap gap-3">
          <Link
            to="/"
            className="no-underline rounded-[15px] px-6 py-[13px] font-display font-extrabold text-[15px] text-white bg-primary-darker"
          >
            {t('video.ctaTry')}
          </Link>
        </div>
      </main>
    </div>
  );
}
