// TASK.md B2 — single place that resolves a word's translation for a
// requested UI language, so every route falls back the same way instead of
// each reimplementing `word.uz ?? word.kaa ?? word.en` at the call site.

export type WordLang = 'kaa' | 'uz';

export function isWordLang(value: unknown): value is WordLang {
  return value === 'kaa' || value === 'uz';
}

/** Reads `?lang=` off a request query, defaulting to `kaa` (today's — and
 * every existing client's — behavior) for anything missing or invalid. */
export function parseWordLang(value: unknown): WordLang {
  return isWordLang(value) ? value : 'kaa';
}

export interface TranslatableWord {
  en: string;
  kaa: string;
  uz: string | null;
}

/** Resolves one word's translation for `lang`, falling back kaa -> en if the
 * requested language isn't filled in for this word (uz is nullable — not
 * every future word is guaranteed a translation the day it's added). */
export function resolveWordText(word: TranslatableWord, lang: WordLang): string {
  if (lang === 'uz') return word.uz ?? word.kaa ?? word.en;
  return word.kaa ?? word.en;
}
