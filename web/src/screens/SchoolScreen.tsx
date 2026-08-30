import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAppStore } from '../store/useAppStore';
import { GroupsSection } from './school/GroupsSection';
import { SettingsSection } from './school/SettingsSection';
import { StatsSection } from './school/StatsSection';
import { StudentsSection } from './school/StudentsSection';
import { TeachersSection } from './school/TeachersSection';

type SectionKey = 'stats' | 'teachers' | 'groups' | 'students' | 'settings';

const SECTIONS: { key: SectionKey; labelKey: string }[] = [
  { key: 'stats', labelKey: 'school.tabStats' },
  { key: 'teachers', labelKey: 'school.tabTeachers' },
  { key: 'groups', labelKey: 'school.tabGroups' },
  { key: 'students', labelKey: 'school.tabStudents' },
  { key: 'settings', labelKey: 'school.tabSettings' },
];

/** The school administration panel — docs/admin-panel-spec.md §5.
 *
 * One school signs in with one account and runs its own roster from here:
 * statistics, teachers, groups, students, and its own credentials. Each
 * section owns its data (they are five separate endpoints and a school works
 * in one at a time), so the shell holds nothing but which one is open. The
 * inactive sections are unmounted rather than hidden, which is also what
 * keeps them honest: switching back re-runs the section's load, so a teacher
 * added in one section is already there when the next one opens. */
export function SchoolScreen() {
  const { t } = useTranslation();
  const schoolName = useAppStore((s) => s.school);
  const [section, setSection] = useState<SectionKey>('stats');

  return (
    <div className="animate-pop max-w-[1000px] mx-auto">
      <h2 className="font-display font-extrabold text-[25px] mb-[18px] text-text">{schoolName || t('school.title')}</h2>

      <div className="overflow-x-auto -mx-1 px-1 mb-5">
        <div className="flex gap-2 w-max" role="tablist" aria-label={t('school.title')}>
          {SECTIONS.map((s) => {
            const on = section === s.key;
            return (
              <button
                key={s.key}
                type="button"
                role="tab"
                aria-selected={on}
                id={`school-tab-${s.key}`}
                aria-controls="school-panel"
                onClick={() => setSection(s.key)}
                className={`py-[9px] px-[16px] rounded-[13px] font-display font-extrabold text-[13.5px] cursor-pointer border-2 whitespace-nowrap ${
                  on ? 'border-[#0EA5E9] bg-[#F0F9FF] text-[#0369A1]' : 'border-border-2 bg-white text-text-softer'
                }`}
              >
                {t(s.labelKey)}
              </button>
            );
          })}
        </div>
      </div>

      <div id="school-panel" role="tabpanel" aria-labelledby={`school-tab-${section}`}>
        {section === 'stats' && <StatsSection />}
        {section === 'teachers' && <TeachersSection />}
        {section === 'groups' && <GroupsSection />}
        {section === 'students' && <StudentsSection />}
        {section === 'settings' && <SettingsSection />}
      </div>
    </div>
  );
}
