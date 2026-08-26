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
  { to: '/app/school', labelKey: 'nav.school', color: '#0EA5E9', administratorOnly: true },
  { to: '/app/profile', labelKey: 'nav.profile', color: '#64748B' },
  { to: '/app/settings', labelKey: 'nav.settings', color: '#94A3B8' },
];
