import i18nInstance from '../../i18n';
import type { LocalizedText } from '../../types/api';

// The topic module's non-component exports live here rather than in
// shared.tsx. Mixing helpers and constants into a file that also exports
// components breaks Fast Refresh for that whole file (react-refresh only
// preserves state when a module exports components and nothing else), so
// editing a topic component used to remount the running session instead of
// hot-swapping it.

/** Picks the current UI language out of a three-language content string.
 * Falls back through uz → en → kaa so a topic still reads if one translation
 * is ever missing, rather than rendering an empty exercise. */
export function localizedText(text: LocalizedText | undefined, lang = i18nInstance.language): string {
  if (!text) return '';
  const key = lang === 'uz' || lang === 'en' || lang === 'kaa' ? lang : 'kaa';
  return text[key] || text.uz || text.en || text.kaa || '';
}

/** Every topic exercise component shares this contract: render `data` with the
 * already-translated `prompt`, then hand the student's raw response to
 * `onAnswer`. Grading happens server-side (POST /api/topics/:unit/answer) — the
 * client never sees an answer key, so components render feedback from the
 * verdict the session screen passes back down via `result`. */
export interface TopicExerciseProps<D> {
  data: D;
  prompt: string;
  /** True once the attempt has been submitted — locks all inputs. */
  disabled: boolean;
  onAnswer: (response: unknown) => void;
}

/** The topic module's accent (--color-lessons), matching its nav entry. */
export const TOPIC_ACCENT = '#14B8A6';
export const TOPIC_ACCENT_DARK = '#0F766E';
export const TOPIC_ACCENT_SOFT = '#F0FDFA';
export const TOPIC_ACCENT_BORDER = '#99F6E4';
