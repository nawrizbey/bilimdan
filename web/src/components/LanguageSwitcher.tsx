import { useTranslation } from 'react-i18next';
import { useAppStore } from '../store/useAppStore';
import type { SupportedLang } from '../i18n';

// Language names are endonyms — "Qaraqalpaqsha" and "O'zbekcha" are the same
// two words regardless of which locale is currently active, so these are
// deliberately NOT i18n keys (see TASK.md B1: "flag-free — use language
// names").
const LANG_LABELS: Record<SupportedLang, string> = {
  en: 'English',
  kaa: 'Qaraqalpaqsha',
  uz: "O'zbekcha",
};

interface LanguageSwitcherProps {
  /** Compact renders as a small inline pill pair (landing page, login
   * screen — no account yet, so this is the only place to set a
   * preference). Full renders as the two-way segmented control used in
   * SettingsScreen. */
  variant?: 'compact' | 'full';
  className?: string;
}

export function LanguageSwitcher({ variant = 'full', className = '' }: LanguageSwitcherProps) {
  const { i18n } = useTranslation();
  const setUiLang = useAppStore((s) => s.setUiLang);
  const current = i18n.language as SupportedLang;

  if (variant === 'compact') {
    return (
      <div className={`inline-flex items-center gap-1 rounded-full bg-white/15 p-1 ${className}`}>
        {(Object.keys(LANG_LABELS) as SupportedLang[]).map((lang) => (
          <button
            key={lang}
            type="button"
            onClick={() => setUiLang(lang)}
            aria-pressed={current === lang}
            className="rounded-full px-3 py-1 text-[12px] font-extrabold cursor-pointer border-none transition-colors"
            style={{
              background: current === lang ? '#fff' : 'transparent',
              color: current === lang ? '#15803D' : 'inherit',
            }}
          >
            {LANG_LABELS[lang]}
          </button>
        ))}
      </div>
    );
  }

  return (
    <div className={`flex gap-[10px] ${className}`}>
      {(Object.keys(LANG_LABELS) as SupportedLang[]).map((lang) => {
        const on = current === lang;
        return (
          <button
            key={lang}
            type="button"
            aria-pressed={on}
            onClick={() => setUiLang(lang)}
            className="flex-1 p-3 rounded-[13px] border-2 font-display font-extrabold text-[14.5px] cursor-pointer transition-all"
            style={{
              borderColor: on ? '#22C55E' : '#E8EDF3',
              background: on ? '#F0FDF4' : '#F8FAFC',
              color: on ? '#15803D' : '#64748B',
            }}
          >
            {LANG_LABELS[lang]}
          </button>
        );
      })}
    </div>
  );
}
