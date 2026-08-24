import i18next from 'i18next';
import { initReactI18next } from 'react-i18next';
import { kaa } from './kaa';
import { uz } from './uz';
import { en } from './en';

// English is now the site's primary/default language, alongside Karakalpak +
// Uzbek. Structured as a map so a future `ru.ts` is a one-line addition here,
// not a refactor.
export const SUPPORTED_LANGS = ['en', 'kaa', 'uz'] as const;
export type SupportedLang = (typeof SUPPORTED_LANGS)[number];

const resources: Record<SupportedLang, { translation: typeof kaa }> = {
  en: { translation: en },
  kaa: { translation: kaa },
  uz: { translation: uz },
};

export function isSupportedLang(value: unknown): value is SupportedLang {
  return typeof value === 'string' && (SUPPORTED_LANGS as readonly string[]).includes(value);
}

const LANG_STORAGE_KEY = 'lang';

function detectInitialLang(): SupportedLang {
  const stored = localStorage.getItem(LANG_STORAGE_KEY);
  if (isSupportedLang(stored)) return stored;

  // navigator.language is a BCP-47 tag ('uz', 'uz-UZ', 'uz-Latn-UZ', …) — only
  // its primary subtag matters here.
  const nav = navigator.language?.split('-')[0]?.toLowerCase();
  if (isSupportedLang(nav)) return nav;

  return 'en';
}

/** Switches the active language and persists the choice to localStorage so
 * it survives a reload without a network round trip. This is the
 * client-only half — `useAppStore`'s `setUiLang` action wraps this AND
 * persists server-side via `PATCH /api/settings` for a logged-in user, so
 * prefer calling that from a component; this is exported for the rare
 * non-React call site (e.g. inside userToFields' side effect). */
export function setLang(lang: SupportedLang): void {
  localStorage.setItem(LANG_STORAGE_KEY, lang);
  void i18next.changeLanguage(lang);
}

void i18next.use(initReactI18next).init({
  resources,
  lng: detectInitialLang(),
  fallbackLng: 'en',
  interpolation: { escapeValue: false },
  // TASK.md B1 accept criterion: "zero missingKeyHandler warnings on a full
  // click-through of every route" — surfaced loudly in dev so a forgotten
  // key is impossible to miss while testing, silent in production.
  saveMissing: import.meta.env.DEV,
  missingKeyHandler: import.meta.env.DEV
    ? (langs, ns, key) => {
        console.error(`[i18n] MISSING KEY for "${langs.join(',')}": ${ns}:${key}`);
      }
    : undefined,
});

export default i18next;
