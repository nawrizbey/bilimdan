import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ContentLoader } from '../components/ContentLoader';
import { RosterTable } from '../components/RosterTable';
import { ApiError } from '../lib/api';
import { getErrorMessage } from '../lib/errorMessage';
import { getSchoolClassRoster, getSchoolClasses, getSchoolOverview } from '../lib/schoolApi';
import type { ClassRosterEntry, SchoolClassSummary, SchoolOverview } from '../types/api';

const SPARK_W = 560;
const SPARK_H = 56;
const SPARK_PAD = 4;

/** A compact, non-interactive trend line — B3 asks for a "30-day activity
 * sparkline", not the full hoverable chart AdminMetrics.tsx has, so this
 * stays a tiny self-contained renderer rather than reusing that component. */
function Sparkline({ points }: { points: SchoolOverview['sparkline'] }) {
  const max = Math.max(1, ...points.map((p) => p.activeCount));
  const stepX = points.length > 1 ? (SPARK_W - SPARK_PAD * 2) / (points.length - 1) : 0;
  const y = (v: number) => SPARK_H - SPARK_PAD - (v / max) * (SPARK_H - SPARK_PAD * 2);
  const path = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${SPARK_PAD + i * stepX} ${y(p.activeCount)}`).join(' ');

  return (
    <svg viewBox={`0 0 ${SPARK_W} ${SPARK_H}`} className="w-full h-auto" preserveAspectRatio="none">
      <path d={path} fill="none" stroke="#0EA5E9" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

export function SchoolScreen() {
  const { t } = useTranslation();
  const [overview, setOverview] = useState<SchoolOverview | null>(null);
  const [classes, setClasses] = useState<SchoolClassSummary[] | null>(null);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [roster, setRoster] = useState<ClassRosterEntry[] | null>(null);
  const [rosterLoading, setRosterLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    Promise.all([getSchoolOverview(), getSchoolClasses()])
      .then(([o, c]) => {
        setOverview(o);
        setClasses(c.classes);
      })
      .catch((err) => setError(err instanceof ApiError ? getErrorMessage(t, err) : String(err)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (selectedId == null) {
      setRoster(null);
      return;
    }
    setRosterLoading(true);
    getSchoolClassRoster(selectedId)
      .then((r) => setRoster(r.roster))
      .catch((err) => setError(err instanceof ApiError ? getErrorMessage(t, err) : String(err)))
      .finally(() => setRosterLoading(false));
  }, [selectedId, t]);

  if (overview === null || classes === null) {
    return <ContentLoader />;
  }

  return (
    <div className="animate-pop max-w-[900px] mx-auto">
      <h2 className="font-display font-extrabold text-[25px] mb-[18px] text-text">{t('school.title')}</h2>

      {error && (
        <div className="bg-danger-light text-danger-dark border border-[#FECACA] rounded-[14px] p-3 mb-4 text-[13.5px] font-bold">{error}</div>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-5">
        {[
          { label: t('school.statStudents'), value: overview.totals.studentsRegistered },
          { label: t('school.statActiveWeek'), value: overview.totals.activeThisWeek },
          { label: t('school.statWordsLearned'), value: overview.totals.wordsLearnedSchoolWide },
          { label: t('school.statAvgStreak'), value: overview.totals.averageStreak },
        ].map((s) => (
          <div key={s.label} className="bg-white border border-border-2 rounded-[18px] p-4" style={{ boxShadow: '0 2px 10px rgba(15,23,42,.04)' }}>
            <div className="text-[11px] font-extrabold text-text-softer tracking-[.04em] mb-1">{s.label}</div>
            <div className="font-display font-extrabold text-[24px] text-text">{s.value}</div>
          </div>
        ))}
      </div>

      <div className="bg-white border border-border-2 rounded-[22px] p-[18px] mb-5" style={{ boxShadow: '0 2px 10px rgba(15,23,42,.04)' }}>
        <div className="text-[11px] font-extrabold text-text-softer tracking-[.06em] mb-3">{t('school.sparklineTitle')}</div>
        <Sparkline points={overview.sparkline} />
      </div>

      <div className="bg-white border border-border-2 rounded-[22px] p-[18px] mb-5 overflow-x-auto" style={{ boxShadow: '0 2px 10px rgba(15,23,42,.04)' }}>
        <div className="text-[11px] font-extrabold text-text-softer tracking-[.06em] mb-3">{t('school.classesTitle')}</div>
        {classes.length === 0 ? (
          <div className="text-[13.5px] font-bold text-text-softer">{t('school.classesEmpty')}</div>
        ) : (
          <table className="w-full text-[13.5px] min-w-[600px]">
            <thead>
              <tr className="text-left text-[11px] font-extrabold text-text-softer tracking-[.04em] border-b border-border-3">
                <th className="py-2 pr-3">{t('school.classesName')}</th>
                <th className="py-2 pr-3">{t('school.classesTeacher')}</th>
                <th className="py-2 pr-3">{t('school.classesMembers')}</th>
                <th className="py-2 pr-3">{t('school.classesAvgWords')}</th>
                <th className="py-2 pr-3">{t('school.classesActiveShare')}</th>
              </tr>
            </thead>
            <tbody>
              {classes.map((c) => {
                const active = selectedId === c.id;
                return (
                  <tr
                    key={c.id}
                    onClick={() => setSelectedId(c.id)}
                    className="border-b border-border-3 last:border-b-0 cursor-pointer transition-colors"
                    style={active ? { background: '#F0F9FF' } : undefined}
                  >
                    <td className="py-[10px] pr-3 font-bold text-text">{c.name}</td>
                    <td className="py-[10px] pr-3 font-bold text-text-softer">{c.teacherName}</td>
                    <td className="py-[10px] pr-3 font-bold text-text-softer">{c.memberCount}</td>
                    <td className="py-[10px] pr-3 font-bold text-text-softer">{c.averageWordsKnown}</td>
                    <td className="py-[10px] pr-3 font-bold text-text-softer">{Math.round(c.activeThisWeekShare * 100)}%</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {selectedId != null && <RosterTable roster={roster} loading={rosterLoading} />}
    </div>
  );
}
