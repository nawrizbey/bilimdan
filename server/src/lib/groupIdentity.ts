/**
 * A group's identity — grade, letter and which of the two English groups the
 * class was split into (docs/admin-panel-spec.md §2). All three are mandatory
 * and drawn from closed sets; there is no free-text group name any more.
 *
 * Kept pure (no prisma, no express) so the validation has unit tests and so
 * both the create and the duplicate-detection paths in routes/school.ts agree
 * on exactly one definition of "a valid group".
 */
import { badRequest } from './errors';

/** Same two grades User.grade uses — the content this platform has is Grade 5/6 only. */
export const GRADES = ['5', '6'] as const;
/** The whole Latin alphabet, not a short list: a school names its classes
 * however its enrolment ran, and a school with a 5-J has no way to say so if
 * the set stops at D. Nothing downstream cares how many there are — the
 * letter is only ever one third of a group's identity. */
export const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M', 'N', 'O', 'P', 'Q', 'R', 'S', 'T', 'U', 'V', 'W', 'X', 'Y', 'Z'] as const;
/** Not "how many groups exist" but "which half of the class this is": a
 * (grade, letter) class is split into at most two English groups. */
export const GROUP_NUMBERS = [1, 2] as const;

export type Grade = (typeof GRADES)[number];
export type Letter = (typeof LETTERS)[number];

export interface GroupIdentity {
  grade: Grade;
  letter: Letter;
  groupNumber: number;
}

export function isGrade(value: unknown): value is Grade {
  return typeof value === 'string' && (GRADES as readonly string[]).includes(value);
}

/**
 * Validates a client-supplied group identity, throwing the AppError the route
 * should surface. The letter is upper-cased first because "5-a" and "5-A" are
 * the same group to everyone except a string comparison, and letting both
 * through would break the unique constraint's promise that a group can only
 * be created once.
 */
export function parseGroupIdentity(input: { grade?: unknown; letter?: unknown; groupNumber?: unknown }): GroupIdentity {
  const { grade, letter, groupNumber } = input;

  if (!isGrade(grade)) throw badRequest('Sinftı tańlań', 'INVALID_GRADE');

  const upperLetter = typeof letter === 'string' ? letter.trim().toUpperCase() : '';
  if (!(LETTERS as readonly string[]).includes(upperLetter)) {
    throw badRequest('Klass háribin tańlań', 'INVALID_LETTER');
  }

  const numberValue = Number(groupNumber);
  if (!(GROUP_NUMBERS as readonly number[]).includes(numberValue)) {
    throw badRequest('Guruh nomerin tańlań', 'INVALID_GROUP_NUMBER');
  }

  return { grade, letter: upperLetter as Letter, groupNumber: numberValue };
}
