export interface NavItem {
  to: string;
  labelKey: string;
  color: string;
  badgeKey?: string;
  // Points at a live numeric value in the store (a skill band score) instead
  // of a static i18n-translated badge like `badgeKey`'s "JONLI".
  skillKey?: 'listening' | 'reading' | 'writing' | 'speaking';
  teacherOnly?: boolean;
  directorOnly?: boolean;
}

export const NAV_ITEMS: NavItem[] = [
  { to: '/app/dashboard', labelKey: 'nav.dashboard', color: '#22C55E' },
  { to: '/app/learn', labelKey: 'nav.learn', color: '#3B82F6' },
  { to: '/app/new-topic', labelKey: 'nav.newTopic', color: '#14B8A6' },
  { to: '/app/battle', labelKey: 'nav.battle', color: '#EC4899', badgeKey: 'nav.liveBadge' },
  { to: '/app/skill/listening', labelKey: 'nav.listening', color: '#06B6D4', skillKey: 'listening' },
  { to: '/app/skill/reading', labelKey: 'nav.reading', color: '#8B5CF6', skillKey: 'reading' },
  { to: '/app/skill/writing', labelKey: 'nav.writing', color: '#F97316', skillKey: 'writing' },
  { to: '/app/skill/speaking', labelKey: 'nav.speaking', color: '#EC4899', skillKey: 'speaking' },
  { to: '/app/leaders', labelKey: 'nav.leaders', color: '#EAB308' },
  { to: '/app/teacher', labelKey: 'nav.teacher', color: '#7C3AED', teacherOnly: true },
  { to: '/app/school', labelKey: 'nav.school', color: '#0EA5E9', directorOnly: true },
  { to: '/app/profile', labelKey: 'nav.profile', color: '#64748B' },
  { to: '/app/settings', labelKey: 'nav.settings', color: '#94A3B8' },
];
