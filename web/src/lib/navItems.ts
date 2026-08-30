export interface NavItem {
  to: string;
  labelKey: string;
  color: string;
  badgeKey?: string;
  // Points at a live numeric value in the store (a skill band score) instead
  // of a static i18n-translated badge like `badgeKey`'s "JONLI".
  skillKey?: 'listening' | 'reading' | 'writing' | 'speaking';
  teacherOnly?: boolean;
  administratorOnly?: boolean;
  /** Match this path exactly rather than as a prefix — needed for a parent
   * route that is also a destination, so it does not stay highlighted while
   * one of its children is open. */
  end?: boolean;
  // A school administrator manages people, not their own learning — these
  // items stay visible for every other role (including teachers, who keep
  // full student-like access) but are hidden once role === 'administrator'.
  // See Sidebar.tsx's filter and docs on the role rename in TASK.md.
  hiddenForAdministrator?: boolean;
}

export const NAV_ITEMS: NavItem[] = [
  { to: '/app/dashboard', labelKey: 'nav.dashboard', color: '#22C55E', hiddenForAdministrator: true },
  { to: '/app/learn', labelKey: 'nav.learn', color: '#3B82F6', hiddenForAdministrator: true },
  { to: '/app/new-topic', labelKey: 'nav.newTopic', color: '#14B8A6', hiddenForAdministrator: true },
  { to: '/app/battle', labelKey: 'nav.battle', color: '#EC4899', badgeKey: 'nav.liveBadge', hiddenForAdministrator: true },
  { to: '/app/skill/listening', labelKey: 'nav.listening', color: '#06B6D4', skillKey: 'listening', hiddenForAdministrator: true },
  { to: '/app/skill/reading', labelKey: 'nav.reading', color: '#8B5CF6', skillKey: 'reading', hiddenForAdministrator: true },
  { to: '/app/skill/writing', labelKey: 'nav.writing', color: '#F97316', skillKey: 'writing', hiddenForAdministrator: true },
  { to: '/app/skill/speaking', labelKey: 'nav.speaking', color: '#EC4899', skillKey: 'speaking', hiddenForAdministrator: true },
  { to: '/app/leaders', labelKey: 'nav.leaders', color: '#EAB308', hiddenForAdministrator: true },
  { to: '/app/teacher', labelKey: 'nav.teacher', color: '#7C3AED', teacherOnly: true },
  // The five administration sections are sidebar entries, not tabs inside one
  // screen — an administrator lives in this panel and reaches any section in
  // one click. `end` on the index route so "Statistika" is not also marked
  // active while a sibling section is open.
  { to: '/app/school', labelKey: 'nav.schoolStats', color: '#0EA5E9', administratorOnly: true, end: true },
  { to: '/app/school/teachers', labelKey: 'nav.schoolTeachers', color: '#7C3AED', administratorOnly: true },
  { to: '/app/school/groups', labelKey: 'nav.schoolGroups', color: '#14B8A6', administratorOnly: true },
  { to: '/app/school/students', labelKey: 'nav.schoolStudents', color: '#22C55E', administratorOnly: true },
  { to: '/app/school/settings', labelKey: 'nav.schoolSettings', color: '#F59E0B', administratorOnly: true },
  { to: '/app/profile', labelKey: 'nav.profile', color: '#64748B' },
  { to: '/app/settings', labelKey: 'nav.settings', color: '#94A3B8' },
];
