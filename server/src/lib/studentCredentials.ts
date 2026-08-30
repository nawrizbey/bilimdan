/**
 * Generated student credentials (docs/admin-panel-spec.md §3.4).
 *
 * The administrator supplies only names: asking someone to invent 30 unique
 * usernames and 30 passwords is the same workflow problem that one-form-at-a-
 * time was, it just moves the tedium. So the server mints both, returns them
 * once in the create response, and never again — passwords are hashed, and a
 * lost one is reset, not recovered.
 *
 * Everything here is pure (no prisma) so the allocation and its collision
 * behaviour are unit-tested; the route supplies the set of taken usernames and
 * owns the retry against the database's unique constraint.
 */
import { randomInt } from 'node:crypto';
import { conflict } from './errors';

const SLUG_MAX = 8;
export const USERNAME_SEQUENCE_MIN = 1;
/** Four digits, as the spec's `45m_0142` shape fixes it. A school hitting
 * 9999 students is not a case worth designing for silently — it throws. */
export const USERNAME_SEQUENCE_MAX = 9999;

/**
 * The per-school username prefix: `45m` for "45-son maktab".
 *
 * Deliberately derived from the school and NOT from the group — a student
 * moved between groups by `PATCH /students/:id` would otherwise carry a
 * username that lies about where they are.
 *
 * Uniqueness across the platform comes from the sequence and the `@unique`
 * constraint on User.username, not from this slug: two schools in different
 * districts may both be "5-son maktab" and will simply share one numbering
 * space, which is harmless.
 */
export function schoolSlug(schoolName: string, schoolId: number): string {
  const ascii = schoolName.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const digits = ascii.match(/\d+/)?.[0] ?? '';
  const words = ascii.split(' ').filter((word) => /[a-z]/.test(word));
  // "45-son maktab" -> "45" + "m": the number is what people call the school
  // by, and the last word ("maktab"/"school") is what disambiguates it from a
  // bare number. Without a number in the name, fall back to its first letters.
  const letters = digits ? (words.at(-1)?.[0] ?? '') : words.join('').slice(0, 3);
  const slug = `${digits}${letters}`.slice(0, SLUG_MAX);
  // A school name with no ASCII at all (a fully Cyrillic entry) still needs a
  // stable, non-empty prefix.
  return slug || `s${schoolId}`;
}

export function formatStudentUsername(slug: string, sequence: number): string {
  return `${slug}_${String(sequence).padStart(4, '0')}`;
}

/**
 * Picks `count` free usernames for a school, lowest sequence first, skipping
 * every username in `taken`.
 *
 * Reusing gaps left by deleted students is intentional: the alternative —
 * always continuing past the highest number ever issued — burns the 4-digit
 * space on accounts that no longer exist, and there is nothing to confuse a
 * reused `45m_0007` with once the original row is gone.
 */
export function allocateStudentUsernames(slug: string, taken: Iterable<string>, count: number): string[] {
  const takenSet = taken instanceof Set ? taken : new Set(taken);
  const allocated: string[] = [];
  for (let sequence = USERNAME_SEQUENCE_MIN; sequence <= USERNAME_SEQUENCE_MAX && allocated.length < count; sequence++) {
    const username = formatStudentUsername(slug, sequence);
    if (!takenSet.has(username)) allocated.push(username);
  }
  if (allocated.length < count) {
    throw conflict('Bul mektep ushın paydalanıwshı atları tawsıldı', 'USERNAME_SPACE_EXHAUSTED');
  }
  return allocated;
}

// Ambiguous characters are left out on purpose: these passwords are read off
// a printed sheet by an 11-year-old, and `l`/`1`/`I` and `o`/`0` are where
// that goes wrong.
const CONSONANTS = 'bdfghjkmnprstvz';
const VOWELS = 'aeu';
const DIGITS = '23456789';
const SYLLABLES = 3;
const PASSWORD_DIGITS = 4;

/**
 * A pronounceable password: three consonant-vowel syllables then four digits
 * ("bekuza4821"), 10 characters — comfortably over ADMIN_CREATED_PASSWORD_MIN
 * and still something a teacher can dictate across a classroom.
 *
 * `randomInt` rather than `Math.random` because this is a credential handed to
 * a real account, not a join code.
 */
export function generateStudentPassword(): string {
  let password = '';
  for (let i = 0; i < SYLLABLES; i++) {
    password += CONSONANTS[randomInt(CONSONANTS.length)] + VOWELS[randomInt(VOWELS.length)];
  }
  for (let i = 0; i < PASSWORD_DIGITS; i++) {
    password += DIGITS[randomInt(DIGITS.length)];
  }
  return password;
}
