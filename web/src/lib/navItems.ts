import type { ApiUser } from '../types/api';

export type Role = ApiUser['role'];

const EVERYONE: readonly Role[] = ['student', 'teacher', 'administrator'];

/** Learning surfaces. A teacher administers other people's learning and does
 * not do the exercises themselves, and a school administrator manages people
 * rather than learning at all — neither has a use for these.
 *
 * Exported because the router guards the same screens this hides: one rule,
 * one definition, so the sidebar and the URL can never disagree about who a
 * screen is for. */
export const LEARNER: readonly Role[] = ['student'];

export interface NavItem {
  to: string;
  labelKey: string;
  color: string;
  badgeKey?: string;
  // Points at a live numeric value in the store (a skill band score) instead
  // of a static i18n-translated badge like `badgeKey`'s "JONLI".
  skillKey?: 'listening' | 'reading' | 'writing' | 'speaking';
  /** Who sees this entry. Required, and stated on every item: a nav entry
   * appearing for the wrong role is the kind of thing nobody notices until a
   * teacher asks why they are being shown a spelling drill. */
  roles: readonly Role[];
  /** Match this path exactly rather than as a prefix — needed for a parent
   * route that is also a destination, so it does not stay highlighted while
   * one of its children is open. */
  end?: boolean;
}

export const NAV_ITEMS: NavItem[] = [
  { to: '/app/dashboard', labelKey: 'nav.dashboard', color: '#22C55E', roles: ['student', 'teacher'] },
  { to: '/app/learn', labelKey: 'nav.learn', color: '#3B82F6', roles: ['student', 'teacher'] },
  { to: '/app/new-topic', labelKey: 'nav.newTopic', color: '#14B8A6', roles: LEARNER },
  { to: '/app/battle', labelKey: 'nav.battle', color: '#EC4899', badgeKey: 'nav.liveBadge', roles: ['student', 'teacher'] },
  { to: '/app/skill/listening', labelKey: 'nav.listening', color: '#06B6D4', skillKey: 'listening', roles: LEARNER },
  { to: '/app/skill/reading', labelKey: 'nav.reading', color: '#8B5CF6', skillKey: 'reading', roles: LEARNER },
  { to: '/app/skill/writing', labelKey: 'nav.writing', color: '#F97316', skillKey: 'writing', roles: LEARNER },
  { to: '/app/skill/speaking', labelKey: 'nav.speaking', color: '#EC4899', skillKey: 'speaking', roles: LEARNER },
  { to: '/app/leaders', labelKey: 'nav.leaders', color: '#EAB308', roles: ['student', 'teacher'] },
  { to: '/app/teacher', labelKey: 'nav.teacher', color: '#7C3AED', roles: ['teacher'] },
  // The five administration sections are sidebar entries, not tabs inside one
  // screen — an administrator lives in this panel and reaches any section in
  // one click. `end` on the index route so "Statistika" is not also marked
  // active while a sibling section is open.
  { to: '/app/school', labelKey: 'nav.schoolStats', color: '#0EA5E9', roles: ['administrator'], end: true },
  { to: '/app/school/teachers', labelKey: 'nav.schoolTeachers', color: '#7C3AED', roles: ['administrator'] },
  { to: '/app/school/groups', labelKey: 'nav.schoolGroups', color: '#14B8A6', roles: ['administrator'] },
  { to: '/app/school/students', labelKey: 'nav.schoolStudents', color: '#22C55E', roles: ['administrator'] },
  { to: '/app/school/settings', labelKey: 'nav.schoolSettings', color: '#F59E0B', roles: ['administrator'] },
  // Profile carries the account actions — language and sign-out — so it has to
  // stay reachable for every role, including the ones with no learning nav.
  { to: '/app/profile', labelKey: 'nav.profile', color: '#64748B', roles: EVERYONE },
  // Settings is audio and daily-goal preferences for doing the exercises.
  { to: '/app/settings', labelKey: 'nav.settings', color: '#94A3B8', roles: LEARNER },
];

/** The nav a given role sees. One definition, because Sidebar and Topbar both
 * need it and a filter copied into two places drifts. */
export function visibleNavItems(role: Role): NavItem[] {
  return NAV_ITEMS.filter((item) => item.roles.includes(role));
}
