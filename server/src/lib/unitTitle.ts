// Same idea as wordText.ts's per-word translation resolver, but for
// Unit.title: the DB row carries all three locales, and every route serving
// a unit picks the one matching the requesting student's own uiLang instead
// of always returning the Karakalpak value.
import { prisma } from '../db';

export type UiLang = 'en' | 'kaa' | 'uz';

const UI_LANGS: readonly string[] = ['en', 'kaa', 'uz'];

export function isUiLang(value: unknown): value is UiLang {
  return typeof value === 'string' && UI_LANGS.includes(value);
}

export interface TranslatableUnitTitle {
  title: string;
  titleEn: string | null;
  titleUz: string | null;
}

/** Resolves a unit's title for `uiLang`, falling back to the Karakalpak
 * `title` if the requested locale isn't filled in (both are nullable —
 * same convention as Word.uz/ru). */
export function resolveUnitTitle(unit: TranslatableUnitTitle, uiLang: string): string {
  if (uiLang === 'en') return unit.titleEn ?? unit.title;
  if (uiLang === 'uz') return unit.titleUz ?? unit.title;
  return unit.title;
}

/** Looks up the requesting student's own uiLang — same one-off `select`
 * pattern routes/ai.ts already uses for its own locale-dependent output. */
export async function getUiLang(userId: number): Promise<UiLang> {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { uiLang: true } });
  return isUiLang(user?.uiLang) ? user!.uiLang : 'en';
}
