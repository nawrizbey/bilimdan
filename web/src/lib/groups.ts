import type { TFunction } from 'i18next';
import type { GroupIdentity } from '../types/api';

// The group domain, in one place — docs/admin-panel-spec.md §0 decision 2:
// grade + letter + group number, all mandatory, no free-text name.

export const GRADES = ['5', '6'] as const;
export type Grade = (typeof GRADES)[number];

// A-Z, mirroring server/src/lib/groupIdentity.ts. Rendered as a select, not
// a chip row: 26 chips is a wall, and the teacher field beside it is already
// a select, so the create form reads as one consistent set of choices.
export const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M', 'N', 'O', 'P', 'Q', 'R', 'S', 'T', 'U', 'V', 'W', 'X', 'Y', 'Z'] as const;
export type Letter = (typeof LETTERS)[number];

export const GROUP_NUMBERS = [1, 2] as const;
export type GroupNumber = (typeof GROUP_NUMBERS)[number];

/** Server cap on one bulk-create call (spec §3.4). */
export const BULK_STUDENT_LIMIT = 60;

/** Minimum for a password an administrator types for someone else — matches
 * the server's ADMIN_CREATED_PASSWORD_MIN. */
export const ADMIN_CREATED_PASSWORD_MIN = 8;

/** The single place a group's display name is composed.
 *
 * The name is never stored (spec §2) — it is built from the identity triple
 * so it can be localized, and it is built *here* so `"6-B 2-guruh"` /
 * `"6-B Group 2"` stays one interpolated i18n key rather than three string
 * concatenations that drift apart across the tree. Every table cell, select
 * option, preview line and confirmation sentence goes through this. */
export function formatGroupName(t: TFunction, group: GroupIdentity): string {
  return t('school.groupName', {
    grade: group.grade,
    letter: group.letter,
    number: group.groupNumber,
  });
}

/** Sort key for group lists: grade, then letter, then group number. The
 * server's order is not guaranteed and an admin scanning a table expects
 * 5-A 1, 5-A 2, 5-B 1, … rather than creation order. */
export function compareGroups(a: GroupIdentity, b: GroupIdentity): number {
  return a.grade.localeCompare(b.grade) || a.letter.localeCompare(b.letter) || a.groupNumber - b.groupNumber;
}

/** Splits pasted bulk input into student names: one per line, blank lines and
 * surrounding whitespace dropped. Kept pure and separate from the component
 * so the "how many will be created" preview and the submitted payload can
 * never disagree. */
export function parseBulkNames(raw: string): string[] {
  return raw
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}
