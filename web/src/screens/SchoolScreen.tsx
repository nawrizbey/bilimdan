import { useTranslation } from 'react-i18next';
import { Outlet } from 'react-router-dom';
import { useAppStore } from '../store/useAppStore';

/** Layout for the school administration panel — docs/admin-panel-spec.md §5.
 *
 * One school signs in with one account and runs its own roster from here:
 * statistics, teachers, groups, students, and its own credentials. Each of
 * those is its own route under `/app/school` and its own entry in the
 * sidebar, so an administrator reaches any of them in one click and can
 * reload or link to one directly — they were briefly tabs inside this
 * screen, which buried them a level deep and left the URL saying nothing
 * about where you were.
 *
 * All this shell holds is the school's name; every section owns its own data
 * (they are five separate endpoints and a school works in one at a time).
 * Routing unmounts the section being left, which is also what keeps them
 * honest: coming back re-runs that section's load, so a teacher added in one
 * section is already there when the next one opens. */
export function SchoolScreen() {
  const { t } = useTranslation();
  const schoolName = useAppStore((s) => s.school);

  return (
    <div className="animate-pop max-w-[1000px] mx-auto">
      <h2 className="font-display font-extrabold text-[25px] mb-[18px] text-text">{schoolName || t('school.title')}</h2>
      <Outlet />
    </div>
  );
}
